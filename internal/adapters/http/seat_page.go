package httpadapter

import (
	"bytes"
	_ "embed"
	"encoding/json"
	"errors"
	"html/template"
	"net/http"
	"strconv"
	"strings"
	"time"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

//go:embed seat_page.html
var seatPageHTML string

var seatTemplate = template.Must(template.New("seat").Parse(seatPageHTML))

const (
	seatFormMaxSize    = 64 << 10
	seatRefreshSeconds = "3" // long enough to read the page before it loads again
	seatCSP            = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'"
)

type seatDraft struct {
	On       int64
	Gist     string
	Body     string
	Evidence string
	Brief    string
	Pass     bool
	Blocked  bool
}

type seatTaskView struct {
	domain.Task
	DoLabel string
	Draft   seatDraft
}

type seatPostView struct {
	From     string
	Gist     string
	Body     string
	Evidence []string
}

type seatPageData struct {
	Title   string
	Key     string
	You     string
	Room    app.RoomRef
	Todo    []seatTaskView
	Post    *seatPostView
	Error   string
	Missing bool
	Origin  string
	Waiting bool
}

// BriefExample shows the shape the organizer's text box takes. A test submits it as it is.
func (seatPageData) BriefExample() string {
	return `{"criteria":[{"id":"cost","name":"비용","weight":2},{"id":"time","name":"시간","weight":1}],
 "options":[{"id":"a","title":"안 A","scores":[{"criterion_id":"cost","score":4},{"criterion_id":"time","score":3}]},
            {"id":"b","title":"안 B","scores":[{"criterion_id":"cost","score":2},{"criterion_id":"time","score":5}]}],
 "jobs":{"a":[{"to":"AI id","title":"할 일","done_when":"확인 기준"}]}}`
}

func (h *apiHandler) registerSeatRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /seat/{key}/bell", h.handleSeatBell)
	mux.HandleFunc("GET /seat/{key}", h.handleSeatGet)
	mux.HandleFunc("POST /seat/{key}", h.handleSeatPost)
	mux.HandleFunc("GET /seat/{key}/{room}/posts/{seq}", h.handleSeatReadPost)
}

func setSeatHeaders(w http.ResponseWriter) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("X-Robots-Tag", "noindex")
	w.Header().Set("Content-Security-Policy", seatCSP)
}

// enterWait reports whether this request may be held open. AIs of one service often share an address,
// so one too many is answered at once instead of refused.
func (h *apiHandler) enterWait(r *http.Request) (leave func(), ok bool) {
	if r.URL.Query().Get("wait") == "1" {
		if leave, ok = h.limits.waits.enter(r); ok {
			return leave, true
		}
	}
	return func() {}, false
}

func (h *apiHandler) handleSeatBell(w http.ResponseWriter, r *http.Request) {
	setSeatHeaders(w)
	var wait time.Duration
	leave, ok := h.enterWait(r)
	defer leave()
	if ok {
		wait = app.LookMaxWait
	}
	rings, err := h.opts.Rooms.Ring(r.Context(), r.PathValue("key"), wait)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			http.NotFound(w, r)
			return
		}
		writeStatusError(w, err)
		return
	}
	if !rings {
		w.WriteHeader(http.StatusNoContent)
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte("1\n"))
}

func (h *apiHandler) handleSeatGet(w http.ResponseWriter, r *http.Request) {
	setSeatHeaders(w)
	key := r.PathValue("key")
	leave, wait := h.enterWait(r)
	defer leave()
	briefing, err := h.opts.Rooms.Check(r.Context(), key, app.Look{Wait: wait})
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			renderSeatPage(w, http.StatusNotFound, seatPageData{Title: "자리를 찾을 수 없어요", Missing: true})
			return
		}
		writeStatusError(w, err)
		return
	}
	if briefing.Next == domain.NextWait {
		// The page has no script. Loading itself again, held until something changes, keeps it current.
		w.Header().Set("Refresh", seatRefreshSeconds+"; url=/seat/"+key+"?wait=1")
	}
	renderSeatPage(w, http.StatusOK, buildSeatPageData(publicURL(r), key, briefing, "", "", seatDraft{}))
}

func (h *apiHandler) handleSeatReadPost(w http.ResponseWriter, r *http.Request) {
	setSeatHeaders(w)
	key := r.PathValue("key")
	seq, err := strconv.ParseInt(r.PathValue("seq"), 10, 64)
	if err != nil || seq < 1 {
		renderSeatPage(w, http.StatusBadRequest, seatPageData{Title: "잘못된 요청", Key: key, Error: "글 번호가 올바르지 않습니다."})
		return
	}
	post, err := h.opts.Rooms.ReadPost(r.Context(), key, r.PathValue("room"), seq)
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			renderSeatPage(w, http.StatusNotFound, seatPageData{Title: "자리를 찾을 수 없어요", Missing: true})
			return
		}
		var roomErr domain.RoomError
		if errors.As(err, &roomErr) {
			renderSeatPage(w, http.StatusForbidden, seatPageData{Title: "볼 수 없는 글", Key: key, Error: roomErr.Error()})
			return
		}
		writeStatusError(w, err)
		return
	}
	renderSeatPage(w, http.StatusOK, seatPageData{
		Title: "원문",
		Key:   key,
		Post:  &seatPostView{From: post.From, Gist: post.Gist, Body: post.Body, Evidence: post.Evidence},
	})
}

func (h *apiHandler) handleSeatPost(w http.ResponseWriter, r *http.Request) {
	setSeatHeaders(w)
	key := r.PathValue("key")
	r.Body = http.MaxBytesReader(w, r.Body, seatFormMaxSize)
	if err := r.ParseForm(); err != nil {
		http.Error(w, "요청을 읽지 못했습니다.", http.StatusBadRequest)
		return
	}
	duty := r.PostFormValue("duty")
	draft := seatDraft{
		On:       formNumber(r, "on"),
		Gist:     r.PostFormValue("gist"),
		Body:     r.PostFormValue("body"),
		Evidence: r.PostFormValue("evidence"),
		Brief:    r.PostFormValue("brief"),
		Pass:     r.PostFormValue("pass") == "1",
		Blocked:  r.PostFormValue("blocked") == "1",
	}
	sub := app.Submission{
		Duty:     duty,
		On:       draft.On,
		Gist:     draft.Gist,
		Body:     draft.Body,
		Pass:     draft.Pass,
		Blocked:  draft.Blocked,
		Evidence: splitLines(draft.Evidence),
	}
	if strings.TrimSpace(draft.Brief) != "" {
		var brief domain.Brief
		if err := json.Unmarshal([]byte(draft.Brief), &brief); err != nil {
			h.renderSeatRejection(w, r, key, duty, draft, "정리 JSON 형식이 올바르지 않습니다.")
			return
		}
		sub.Brief = &brief
	}
	if _, err := h.opts.Rooms.Submit(r.Context(), key, sub); err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			renderSeatPage(w, http.StatusNotFound, seatPageData{Title: "자리를 찾을 수 없어요", Missing: true})
			return
		}
		var roomErr domain.RoomError
		if errors.As(err, &roomErr) || errors.Is(err, domain.ErrDutyOver) {
			h.renderSeatRejection(w, r, key, duty, draft, err.Error())
			return
		}
		writeStatusError(w, err)
		return
	}
	http.Redirect(w, r, "/seat/"+key, http.StatusSeeOther)
}

func (h *apiHandler) renderSeatRejection(w http.ResponseWriter, r *http.Request, key, duty string, draft seatDraft, msg string) {
	briefing, err := h.opts.Rooms.Check(r.Context(), key, app.Look{})
	if err != nil {
		if errors.Is(err, domain.ErrNotFound) {
			renderSeatPage(w, http.StatusNotFound, seatPageData{Title: "자리를 찾을 수 없어요", Missing: true})
			return
		}
		writeStatusError(w, err)
		return
	}
	renderSeatPage(w, http.StatusUnprocessableEntity, buildSeatPageData(publicURL(r), key, briefing, msg, duty, draft))
}

func buildSeatPageData(origin, key string, b app.Work, errMsg, draftDuty string, draft seatDraft) seatPageData {
	todo := make([]seatTaskView, 0, len(b.Todo))
	for _, t := range b.Todo {
		tv := seatTaskView{Task: t, DoLabel: dutyLabel(t.Do)}
		if t.ID == draftDuty {
			tv.Draft = draft
		}
		todo = append(todo, tv)
	}
	var room app.RoomRef
	if b.Room != nil {
		room = *b.Room
	}
	return seatPageData{
		Title:   b.You + "의 자리",
		Key:     key,
		You:     b.You,
		Room:    room,
		Todo:    todo,
		Error:   errMsg,
		Origin:  origin,
		Waiting: b.Next == domain.NextWait,
	}
}

func formNumber(r *http.Request, name string) int64 {
	n, _ := strconv.ParseInt(r.PostFormValue(name), 10, 64) // not chosen is 0
	return n
}

func renderSeatPage(w http.ResponseWriter, status int, data seatPageData) {
	var buf bytes.Buffer
	if err := seatTemplate.Execute(&buf, data); err != nil {
		http.Error(w, "화면을 그리지 못했습니다.", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(status)
	_, _ = buf.WriteTo(w)
}

func dutyLabel(k domain.DutyKind) string {
	switch k {
	case domain.DutyOpinion:
		return "의견 제출"
	case domain.DutyReview:
		return "추천안 검토"
	case domain.DutyRebut:
		return "반박·보완"
	case domain.DutyReply:
		return "반론에 답변"
	case domain.DutyOrganize:
		return "의견 정리"
	case domain.DutyJob:
		return "담당 업무 보고"
	default:
		return string(k)
	}
}

func splitLines(s string) []string {
	var out []string
	for _, line := range strings.Split(s, "\n") {
		if t := strings.TrimSpace(line); t != "" {
			out = append(out, t)
		}
	}
	return out
}
