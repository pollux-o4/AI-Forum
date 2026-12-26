package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"os"
	"os/exec"
	"strings"
	"time"

	httpadapter "ai-forum/internal/adapters/http"
	"ai-forum/internal/adapters/localai"
	"ai-forum/internal/app"
	"ai-forum/internal/domain"
)

// personalRooms bounds the list, not the owner: every room is read to draw the lobby.
const personalRooms = 200

// check refuses a personal server that others could reach: it has no login of its own.
func (o options) check() error {
	if !o.personal {
		return nil
	}
	host, _, err := net.SplitHostPort(o.addr)
	if err != nil {
		return fmt.Errorf("read -addr: %w", err)
	}
	if ip := net.ParseIP(host); host != "localhost" && (ip == nil || !ip.IsLoopback()) {
		return errors.New("-personal has no login, so -addr must be this PC only, like 127.0.0.1:8080")
	}
	return nil
}

type personalParts struct {
	http   *httpadapter.Personal
	rooms  []app.RoomsOption
	models domain.Completer // nil when this PC has no AI program
}

func openPersonal(ctx context.Context, accounts *app.Accounts, hosts string) (personalParts, error) {
	owner, err := accounts.Owner(ctx)
	if err != nil {
		return personalParts{}, fmt.Errorf("open the owner's account: %w", err)
	}
	pool := localai.Find(exec.LookPath, os.Environ())
	parts := personalParts{
		http:  &httpadapter.Personal{Owner: owner, AIs: pool, Hosts: strings.FieldsFunc(hosts, func(r rune) bool { return r == ',' || r == ' ' })},
		rooms: []app.RoomsOption{app.WithRoomLimit(personalRooms), app.WithLocalRoommates(app.LocalRoommates{AIs: pool, Now: time.Now})},
	}
	if len(pool.Apps()) == 0 {
		log.Print("neither claude nor codex is on PATH: rooms can still invite AIs by address")
		return parts, nil
	}
	parts.models = pool
	// The lobby opens meanwhile and shows what is known so far.
	go pool.Check(ctx)
	return parts, nil
}
