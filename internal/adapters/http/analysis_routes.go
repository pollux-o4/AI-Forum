package httpadapter

import (
	"net/http"

	"ai-forum/internal/domain"
)

func (h *apiHandler) registerAnalysisRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/analyses", h.handleListAnalyses)
	mux.HandleFunc("POST /api/analyses", h.handleAnalyze)
	mux.HandleFunc("DELETE /api/analyses/{id}", h.handleDeleteAnalysis)
}

func (h *apiHandler) handleListAnalyses(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	list, err := h.opts.Analyst.List(r.Context(), account.ID)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	if list == nil {
		list = []domain.Analysis{}
	}
	writeJSON(w, http.StatusOK, list)
}

type analyzeRequest struct {
	Topic string `json:"topic"`
}

func (h *apiHandler) handleAnalyze(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	var req analyzeRequest
	if !decodeBody(w, r, &req) {
		return
	}
	analysis, err := h.opts.Analyst.Analyze(r.Context(), account, req.Topic)
	if err != nil {
		writeStatusError(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, analysis)
}

func (h *apiHandler) handleDeleteAnalysis(w http.ResponseWriter, r *http.Request) {
	account, ok := signedInAccount(w, r)
	if !ok {
		return
	}
	writeDone(w, h.opts.Analyst.Delete(r.Context(), account.ID, r.PathValue("id")))
}
