package domain

import (
	"math/rand/v2"
	"reflect"
	"slices"
	"testing"
	"time"
)

// FORUM-010 invariant: whatever order the sources answer in, the list is the same, loses nothing,
// and shows what waits for the owner before everything else.
func TestForum010SpaceOrderDoesNotDependOnTheSources(t *testing.T) {
	kinds := []SpaceKind{SpaceForum, SpaceRoom, SpaceAnalysis}
	for seed := range uint64(300) {
		rng := rand.New(rand.NewPCG(seed, 10)) //nolint:gosec // 되풀이할 수 있는 난수가 필요하다.
		spaces := make([]Space, rng.IntN(12))
		for i := range spaces {
			// 같은 시각과 같은 종류가 자주 겹쳐야 순서가 흔들리는 경우를 만난다.
			spaces[i] = Space{
				Kind: kinds[rng.IntN(len(kinds))], ID: string(rune('a' + i)),
				At: time.Unix(rng.Int64N(3), 0), Yours: rng.IntN(3),
			}
		}
		other := slices.Clone(spaces)
		rng.Shuffle(len(other), func(i, j int) { other[i], other[j] = other[j], other[i] })
		SortSpaces(spaces)
		SortSpaces(other)
		if !reflect.DeepEqual(spaces, other) {
			t.Fatalf("seed %d: %v != %v", seed, spaces, other)
		}
		for i := 1; i < len(spaces); i++ {
			a, b := spaces[i-1], spaces[i]
			if (a.Yours == 0 && b.Yours > 0) || ((a.Yours > 0) == (b.Yours > 0) && a.At.Before(b.At)) {
				t.Fatalf("seed %d: %v before %v", seed, a, b)
			}
		}
	}
}
