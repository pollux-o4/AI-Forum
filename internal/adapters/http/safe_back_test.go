package httpadapter

import "testing"

// FORUM-009. 브라우저는 탭과 줄바꿈을 빼고 역슬래시를 슬래시로 읽는다. 그렇게 읽어도 이 사이트를 떠나지 않는다.
func TestForum009SignInNeverLeavesTheSite(t *testing.T) {
	for back, want := range map[string]string{
		"/session/a?x=1": "/session/a?x=1",
		"":               "/", "//evil.example": "/", "https://evil.example": "/",
		"/\t/evil.example": "/", "/\n/evil.example": "/", `/\evil.example`: "/",
	} {
		if got := safeBack(back); got != want {
			t.Errorf("safeBack(%q) = %q, want %q", back, got, want)
		}
	}
}
