package orders

import "testing"

func TestOrderStateTransitions(t *testing.T) {
	states := []Status{Placed, Fulfilled, Cancelled, "unknown"}
	allowed := map[[2]Status]bool{{Placed, Fulfilled}: true, {Placed, Cancelled}: true}
	for _, from := range states {
		for _, next := range states {
			t.Run(string(from)+"_to_"+string(next), func(t *testing.T) {
				want := allowed[[2]Status{from, next}]
				if got := from.CanTransitionTo(next); got != want {
					t.Errorf("transition from %q to %q = %t, want %t", from, next, got, want)
				}
			})
		}
	}
}
