package domain

import (
	"fmt"
	"strings"
)

// Recommended returns the option with the best score. Every decision has one.
func (d Decision) Recommended() Option { return d.option(d.RecommendedID) }

func (d Decision) option(id string) Option {
	for _, o := range d.Options {
		if o.ID == id {
			return o
		}
	}
	return Option{}
}

func (d Decision) criterion(id string) Criterion {
	for _, c := range d.Criteria {
		if c.ID == id {
			return c
		}
	}
	return Criterion{}
}

// ToMarkdown writes the conclusion first, then the comparison that supports it.
func (d Decision) ToMarkdown() string {
	var b strings.Builder
	best := d.Recommended()
	fmt.Fprintf(&b, "# %s\n\n## 추천: %s\n\n%s\n\n## 비교\n\n| 대안 |", d.Topic, best.Title, best.Summary)
	for _, c := range d.Criteria {
		fmt.Fprintf(&b, " %s (%.0f%%) |", cell(c.Name), c.Weight*100)
	}
	b.WriteString(" 종합 |\n|---|" + strings.Repeat("---|", len(d.Criteria)+1) + "\n")
	for _, o := range d.Options {
		fmt.Fprintf(&b, "| %s |", cell(o.Title))
		for _, s := range o.Scores {
			fmt.Fprintf(&b, " %d |", s.Score)
		}
		fmt.Fprintf(&b, " %.1f |\n", o.Total)
	}
	if len(d.Flips) > 0 {
		b.WriteString("\n## 추천이 바뀌는 조건\n\n")
		for _, f := range d.Flips {
			direction := "넘으면"
			if f.ToShare < f.FromShare {
				direction = "밑돌면"
			}
			fmt.Fprintf(&b, "- %s의 비중이 %.0f%%를 %s %s\n", d.criterion(f.CriterionID).Name, f.ToShare*100, direction, d.option(f.OptionID).Title)
		}
	}
	if len(d.Views) > 0 {
		b.WriteString("\n## 전문가 의견\n\n")
		for _, v := range d.Views {
			fmt.Fprintf(&b, "- **%s**: %s\n", v.Lens, v.Summary)
		}
	}
	if len(d.Caveats) > 0 {
		b.WriteString("\n## 확인 필요 사항\n\n")
		for _, c := range d.Caveats {
			b.WriteString("- " + c + "\n")
		}
	}
	return b.String()
}

func cell(s string) string {
	return strings.NewReplacer("|", "\\|", "\n", " ").Replace(s)
}
