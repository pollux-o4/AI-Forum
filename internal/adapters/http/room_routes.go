package httpadapter

import (
	"context"
	"io"
	"mime"
	"net/http"
	"strconv"

	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

func (h *apiHandler) registerRoomRoutes(mux *http.ServeMux) {
	rooms := h.opts.Rooms
	type titled struct {
		Title string `json:"title"`
	}
	type named struct {
		Name      string `json:"name"`
		App       string `json:"app"`
		Companion string `json:"companion"` // an AI connected before; name and app are not needed then
	}
	type settings struct {
		Title string `json:"title"`
		Auto  bool   `json:"auto"`
	}
	mux.HandleFunc("GET /api/rooms/boot", func(w http.ResponseWriter, r *http.Request) {
		account, ownerID, ok := h.firstAccount(w, r)
		if !ok {
			return
		}
		list, err := rooms.List(r.Context(), ownerID)
		if err != nil {
			writeStatusError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"account":  account,
			"rooms":    append([]domain.Room{}, list...),
			"starters": append([]string{}, h.opts.RoomStarters...),
		})
	})
	mux.HandleFunc("GET /api/rooms", asOwner(func(r *http.Request, owner string, _ struct{}) (any, error) {
		list, err := rooms.List(r.Context(), owner)
		return map[string]any{"rooms": append([]domain.Room{}, list...)}, err
	}))
	mux.HandleFunc("POST /api/rooms", asOwner(func(r *http.Request, owner string, req titled) (any, error) {
		return rooms.Create(r.Context(), owner, req.Title)
	}))
	mux.HandleFunc("GET /api/rooms/{id}", asOwner(func(r *http.Request, owner string, _ struct{}) (any, error) {
		return rooms.View(r.Context(), owner, r.PathValue("id"))
	}))
	mux.HandleFunc("PUT /api/rooms/{id}", asOwner(func(r *http.Request, owner string, req settings) (any, error) {
		return rooms.Configure(r.Context(), owner, r.PathValue("id"), req.Title, req.Auto)
	}))
	mux.HandleFunc("DELETE /api/rooms/{id}", func(w http.ResponseWriter, r *http.Request) {
		account, ok := signedInAccount(w, r)
		if !ok {
			return
		}
		writeDone(w, rooms.Delete(r.Context(), account.ID, r.PathValue("id")))
	})
	mux.HandleFunc("POST /api/rooms/{id}/ais", asOwner(func(r *http.Request, owner string, req named) (any, error) {
		if req.Companion != "" {
			return rooms.Bring(r.Context(), owner, r.PathValue("id"), req.Companion)
		}
		return rooms.AddAI(r.Context(), owner, r.PathValue("id"), req.Name, req.App)
	}))
	mux.HandleFunc("DELETE /api/rooms/{id}/ais/{ai}", asOwner(func(r *http.Request, owner string, _ struct{}) (any, error) {
		return rooms.RemoveAI(r.Context(), owner, r.PathValue("id"), r.PathValue("ai"))
	}))
	mux.HandleFunc("POST /api/rooms/{id}/act", asOwner(func(r *http.Request, owner string, req roomAct) (any, error) {
		return rooms.Act(r.Context(), owner, r.PathValue("id"), req.post())
	}))
	mux.HandleFunc("GET /api/rooms/{id}/posts/{seq}", asOwner(func(r *http.Request, owner string, _ struct{}) (any, error) {
		seq, err := strconv.ParseInt(r.PathValue("seq"), 10, 64)
		if err != nil {
			return nil, domain.ErrNotFound
		}
		return rooms.Post(r.Context(), owner, r.PathValue("id"), seq)
	}))
	mux.HandleFunc("GET /api/rooms/{id}/posts/{seq}/files/{n}", h.handleRoomFile)
	mux.HandleFunc("GET /api/rooms/{id}/live", h.handleRoomLive)
	h.registerCompanionRoutes(mux)
}

// roomAct is what the owner may send; the rest of a post is filled in by the server.
type roomAct struct {
	Kind   domain.PostKind `json:"kind"`
	Ask    int64           `json:"ask"`
	Job    int             `json:"job"`
	To     string          `json:"to"`
	Body   string          `json:"body"`
	Option string          `json:"option"`
}

func (a roomAct) post() domain.Post {
	return domain.Post{Kind: a.Kind, Ask: a.Ask, Job: a.Job, To: a.To, Body: a.Body, Option: a.Option}
}

// asOwner runs the shared account check -> JSON body -> use case -> JSON answer of the room API.
func asOwner[Req any](fn func(r *http.Request, owner string, req Req) (any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		account, ok := signedInAccount(w, r)
		if !ok {
			return
		}
		var req Req
		if _, bodyless := any(req).(struct{}); !bodyless && !decodeBody(w, r, &req) {
			return
		}
		out, err := fn(r, account.ID, req)
		if err != nil {
			writeStatusError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, out)
	}
}

// handleRoomFile saves one finished text. A browser must never run what an AI wrote.
func (h *apiHandler) handleRoomFile(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	seq, _ := strconv.ParseInt(r.PathValue("seq"), 10, 64)
	n, _ := strconv.Atoi(r.PathValue("n"))
	post, err := h.opts.Rooms.Post(r.Context(), account.ID, r.PathValue("id"), seq)
	if err == nil && (n < 1 || n > len(post.Files)) {
		err = domain.ErrNotFound
	}
	if err != nil {
		writeStatusError(w, err)
		return
	}
	file := post.Files[n-1]
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": file.Name}))
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Cache-Control", "private, no-store")
	_, _ = io.WriteString(w, file.Content)
}

func (h *apiHandler) handleRoomLive(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	roomID := r.PathValue("id")
	view := func(ctx context.Context) (app.RoomView, error) { return h.opts.Rooms.View(ctx, account.ID, roomID) }
	if _, err := view(r.Context()); err != nil {
		writeStatusError(w, err)
		return
	}
	h.opts.Hub.ServeRoomWS(w, r, roomID, view)
}
