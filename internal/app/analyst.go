package app

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"ai-forum/internal/domain"
)

const (
	maxTopicRunes = 500
	// 상한에는 모델이 생각하는 분량도 들어간다. 쓴 만큼만 청구되므로 넉넉히 둔다.
	opinionTokens    = 4000
	conclusionTokens = 8000
	analysisTimeout  = 3 * time.Minute
)

// Ledger charges and returns credits. Accounts implements it.
type Ledger interface {
	Spend(ctx context.Context, accountID, ref string, cost int) error
	Refund(ctx context.Context, accountID, ref string) error
}

// AnalysisStore keeps finished analyses.
type AnalysisStore interface {
	SaveAnalysis(ctx context.Context, analysis domain.Analysis) error
	ListAnalyses(ctx context.Context, ownerID string) ([]domain.Analysis, error)
	DeleteAnalysis(ctx context.Context, ownerID, id string) error
}

// Analyst turns opinions into a computed decision (FORUM-004, DATA-002).
type Analyst struct {
	models domain.Completer
	ledger Ledger
	store  AnalysisStore
}

// NewAnalyst constructs an Analyst.
func NewAnalyst(models domain.Completer, ledger Ledger, store AnalysisStore) *Analyst {
	return &Analyst{models: models, ledger: ledger, store: store}
}

// List returns the account's saved analyses, newest first.
func (a *Analyst) List(ctx context.Context, ownerID string) ([]domain.Analysis, error) {
	return a.store.ListAnalyses(ctx, ownerID)
}

// Spaces lists the account's analyses for the lobby.
func (a *Analyst) Spaces(ctx context.Context, ownerID string) ([]domain.Space, error) {
	list, err := a.store.ListAnalyses(ctx, ownerID)
	if err != nil {
		return nil, err
	}
	spaces := make([]domain.Space, 0, len(list))
	for _, an := range list {
		spaces = append(spaces, domain.Space{
			Kind:  domain.SpaceAnalysis,
			ID:    an.ID,
			Title: an.Decision.Topic,
			At:    an.CreatedAt,
			Pick:  an.Decision.Recommended().Title,
		})
	}
	return spaces, nil
}

// Delete removes one analysis owned by the account, or returns domain.ErrNotFound.
func (a *Analyst) Delete(ctx context.Context, ownerID, id string) error {
	return a.store.DeleteAnalysis(ctx, ownerID, id)
}

// Analyze asks every expert at once, compares the options and saves the result.
// The credit is returned if no result can be delivered. Leaving the page does not stop the work:
// the models are already paid for, and the result waits in the history.
func (a *Analyst) Analyze(ctx context.Context, account domain.Account, topic string) (domain.Analysis, error) {
	topic, err := cleanTopic(topic)
	if err != nil {
		return domain.Analysis{}, err
	}
	plan, ok := domain.PlanByID(account.Plan)
	if !ok {
		return domain.Analysis{}, fmt.Errorf("unknown plan %q", account.Plan)
	}
	id := randomID("analysis")
	if err := a.ledger.Spend(ctx, account.ID, id, domain.QuickAnalysisCredits); err != nil {
		return domain.Analysis{}, err
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), analysisTimeout)
	defer cancel()
	result, err := a.analyze(ctx, plan, topic)
	if err == nil {
		result.ID, result.OwnerID = id, account.ID
		err = a.store.SaveAnalysis(ctx, result)
	}
	if err != nil {
		// 제한 시간이 지났어도 환불은 끝낸다.
		return domain.Analysis{}, errors.Join(err, a.ledger.Refund(context.WithoutCancel(ctx), account.ID, id))
	}
	return result, nil
}

func (a *Analyst) analyze(ctx context.Context, plan domain.Plan, topic string) (domain.Analysis, error) {
	experts := domain.Experts(plan.Experts)
	views := make([]domain.ExpertView, len(experts))
	failures := make([]error, len(experts))
	var wg sync.WaitGroup
	for i, e := range experts {
		wg.Go(func() { views[i], failures[i] = a.opinion(ctx, plan.Engine, i, e, topic) })
	}
	wg.Wait()

	heard := make([]domain.ExpertView, 0, len(experts))
	var missing []string
	for i, e := range experts {
		if failures[i] != nil {
			missing = append(missing, e.Lens)
			continue
		}
		heard = append(heard, views[i])
	}
	if len(heard) < 2 {
		return domain.Analysis{}, unavailable(errors.Join(failures...))
	}
	decision, err := a.compare(ctx, plan.Engine, topic, heard)
	if err != nil {
		return domain.Analysis{}, unavailable(err)
	}
	if len(missing) > 0 {
		decision.Caveats = append(decision.Caveats, "응답이 없어 제외된 관점: "+strings.Join(missing, ", "))
	}
	return domain.Analysis{Decision: decision, CreatedAt: time.Now().UTC()}, nil
}

func (a *Analyst) opinion(ctx context.Context, engine domain.Engine, seat int, e domain.Expert, topic string) (domain.ExpertView, error) {
	done, err := a.models.Complete(ctx, domain.Prompt{
		Engine:    engine,
		Seat:      seat,
		System:    opinionRules + "\n\n당신의 관점: " + e.Lens + ". " + e.Focus,
		User:      quoted("주제", topic),
		Schema:    opinionSchema,
		MaxTokens: opinionTokens,
	})
	if err != nil {
		return domain.ExpertView{}, err
	}
	var out struct {
		Opinion string `json:"opinion"`
	}
	if err := json.Unmarshal(done.JSON, &out); err != nil {
		return domain.ExpertView{}, fmt.Errorf("read opinion: %w", err)
	}
	if strings.TrimSpace(out.Opinion) == "" {
		return domain.ExpertView{}, errors.New("expert gave an empty opinion")
	}
	return domain.ExpertView{Lens: e.Lens, Summary: strings.TrimSpace(out.Opinion)}, nil
}

// Conclude compares the options of a finished forum for its proceedings.
func (a *Analyst) Conclude(ctx context.Context, snap domain.SessionSnapshot) (domain.Decision, error) {
	return a.compare(ctx, snap.Session.Engine, snap.Session.Topic, forumViews(snap),
		quoted("처음 낸 안", encode(firstProposals(snap))), quoted("쟁점별 현재판", encode(snap.Points.Digest(maxPointsCompared))))
}

const maxPointsCompared = 16

func encode(v any) string {
	raw, _ := json.Marshal(v) // domain values always encode
	return string(raw)
}

// firstProposals are the presentations. A speaker who spent the panel answering others would
// otherwise lose the option they came with.
func firstProposals(snap domain.SessionSnapshot) map[string]string {
	first := map[string]string{}
	for _, ev := range snap.StageEvents {
		if ev.SpeechAct != domain.ActPresent {
			continue
		}
		if p, ok := findParticipantByID(snap.Session.Participants, ev.SpeakerID); ok {
			first[truncateChars(firstNonEmpty(p.Perspective.Lens, p.Name), maxPersonaRunes)] = truncateChars(ev.Body, 600)
		}
	}
	return first
}

// forumViews keeps each speaker's latest position, which is what the result shows.
func forumViews(snap domain.SessionSnapshot) []domain.ExpertView {
	latest := map[string]string{}
	for _, ev := range snap.StageEvents {
		latest[ev.SpeakerID] = truncateChars(ev.Body, 600)
	}
	views := make([]domain.ExpertView, 0, len(snap.Session.Participants))
	for _, p := range snap.Session.Participants {
		if said := latest[p.ID]; said != "" {
			views = append(views, domain.ExpertView{Lens: truncateChars(firstNonEmpty(p.Perspective.Lens, p.Name), maxPersonaRunes), Summary: said})
		}
	}
	return views
}

// compare asks once for options and scores, and once more with the reason if the table is unusable.
func (a *Analyst) compare(ctx context.Context, engine domain.Engine, topic string, views []domain.ExpertView, material ...string) (domain.Decision, error) {
	prompt := domain.Prompt{
		Engine:    engine,
		System:    comparisonRules,
		User:      quoted("주제", topic) + "\n" + strings.Join(append([]string{quoted("전문가 의견", encode(views))}, material...), "\n"),
		Schema:    comparisonSchema,
		MaxTokens: conclusionTokens,
	}
	var problem error
	for range 2 {
		done, err := a.models.Complete(ctx, prompt)
		if err != nil {
			return domain.Decision{}, err
		}
		var draft domain.DecisionDraft
		if problem = json.Unmarshal(done.JSON, &draft); problem == nil {
			draft.Views = views
			var decision domain.Decision
			if decision, problem = domain.Decide(topic, draft); problem == nil {
				return decision, nil
			}
		}
		prompt.User += "\n직전 답은 쓸 수 없었다. 고칠 점: " + problem.Error()
	}
	return domain.Decision{}, fmt.Errorf("compare options: %w", problem)
}

// unavailable tells users the service could not answer, and keeps the cause for the log.
func unavailable(cause error) error { return errors.Join(domain.ErrHostedUnavailable, cause) }

func cleanTopic(topic string) (string, error) {
	topic = strings.TrimSpace(topic)
	if topic == "" {
		return "", errors.New("주제를 입력해 주세요. (required)")
	}
	if utf8.RuneCountInString(topic) > maxTopicRunes {
		return "", fmt.Errorf("주제는 %d자까지 입력할 수 있어요. (invalid)", maxTopicRunes)
	}
	return topic, nil
}
