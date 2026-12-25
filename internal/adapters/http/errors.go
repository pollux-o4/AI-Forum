package httpadapter

import (
	"cmp"
	"errors"
	"log"
	"math"
	"net/http"
	"strconv"
	"strings"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// apiErrorRule maps a sentinel error to a status and a stable code. The first match wins.
type apiErrorRule struct {
	target error
	status int
	code   string
	msg    string // empty: send the target's own text, which is written for users
}

var apiErrorRules = []apiErrorRule{
	{domain.ErrAllowanceSpent, http.StatusPaymentRequired, "allowance_spent", ""},
	{domain.ErrServiceBusy, http.StatusServiceUnavailable, "service_busy", ""},
	{domain.ErrHostedUnavailable, http.StatusServiceUnavailable, "hosted_unavailable", ""},
	{app.ErrPaymentsClosed, http.StatusConflict, "payments_closed", ""},
	{app.ErrAlreadySubscribed, http.StatusConflict, "already_subscribed", ""},
	{app.ErrNoBillingAccount, http.StatusConflict, "no_billing_account", ""},
	{app.ErrInvalidPlan, http.StatusBadRequest, "invalid_plan", "선택할 수 없는 이용권이에요."},
	{app.ErrInvalidBillingEvent, http.StatusBadRequest, "invalid_event", "결제 내역을 확인하지 못했어요."},
	{app.ErrForumFull, http.StatusConflict, "forum_full", ""},
	{app.ErrQuestionClosed, http.StatusConflict, "question_closed", ""},
	{domain.ErrSeatTaken, http.StatusConflict, "seat_taken", ""},
	{domain.ErrDutyOver, http.StatusConflict, "duty_over", ""},
	{domain.ErrPostConflict, http.StatusConflict, "try_again", "다른 변경과 겹쳤어요. 다시 시도해 주세요."},
	{app.ErrStillSubscribed, http.StatusConflict, "still_subscribed", ""},
	{app.ErrNotKept, http.StatusConflict, "not_kept", ""},
	{domain.ErrNotFound, http.StatusNotFound, "not_found", "요청한 항목을 찾을 수 없어요."},
}

// writeStatusError answers a use-case error. Only mapped and deliberately user-facing messages reach the
// client; any other error is logged and answered with a generic message.
func writeStatusError(w http.ResponseWriter, err error) {
	var roomErr domain.RoomError
	if errors.As(err, &roomErr) {
		writeCoded(w, http.StatusBadRequest, "room_refused", roomErr.Error())
		return
	}
	var tooFast *domain.RateLimitError
	if errors.As(err, &tooFast) {
		w.Header().Set("Retry-After", strconv.Itoa(max(1, int(math.Ceil(tooFast.RetryAfter.Seconds())))))
		writeCoded(w, http.StatusTooManyRequests, "slow_down", tooFast.Message)
		return
	}
	for _, rule := range apiErrorRules {
		if errors.Is(err, rule.target) {
			if rule.status >= http.StatusInternalServerError {
				log.Printf("api unavailable: %v", err)
			}
			writeCoded(w, rule.status, rule.code, cmp.Or(rule.msg, rule.target.Error()))
			return
		}
	}
	msg := err.Error()
	lower := strings.ToLower(msg)
	switch {
	case strings.Contains(lower, "not found"):
		writeCoded(w, http.StatusNotFound, "not_found", msg)
	case strings.Contains(lower, "invalid"), strings.Contains(lower, "required"):
		writeCoded(w, http.StatusBadRequest, "invalid_request", msg)
	default:
		log.Printf("api internal error: %v", err)
		writeCoded(w, http.StatusInternalServerError, "internal", "요청을 처리하지 못했어요.")
	}
}

func writeCoded(w http.ResponseWriter, status int, code, msg string) {
	writeJSON(w, status, map[string]string{"error": msg, "code": code})
}
