#!/bin/bash
# TEMPORARY (t188): what launchd does with gonogo --pty-host on a real macOS runner. Prints; never fails the job on purpose.
set -u
uid=$(id -u)
label=com.ulm0.gonogo
health() { curl -fsS -m 2 http://127.0.0.1:7788/rooms/health >/dev/null 2>&1; }
tree() { echo "--- processes ($1)"; ps -axo pid,ppid,pgid,sess,stat,command | grep -E '[g]onogo|[s]leep 1234567' | cut -c1-200; }
job() { echo "--- launchctl print ($1)"; launchctl print "gui/$uid/$label" 2>&1 | grep -E 'state|pid|last exit|active count|spawn type|runs|forks|abandon' | head -20; }
ts() { python3 -c 'import time;print(f"{time.time():.1f}")'; }
echo "=== domains"
launchctl print "gui/$uid" >/dev/null 2>&1 && echo "gui/$uid: yes" || echo "gui/$uid: no"
launchctl print "user/$uid" >/dev/null 2>&1 && echo "user/$uid: yes" || echo "user/$uid: no"
launchctl managername 2>&1; launchctl asuser "$uid" launchctl managername 2>&1
echo "=== 1. install --pty-host (fresh)"
gonogo service install --pty-host --port 7788 2>&1; echo "exit $?"
for i in $(seq 1 40); do health && break; sleep 1; done; health && echo healthy || { echo NOT-healthy; tail -40 ~/Library/Logs/gonogo.log; }
tree after-install; job after-install
echo "=== 2. an agent in the pty host"
curl -fsS -X POST -H "Authorization: Bearer $(cat ~/.gonogo/token)" -H 'content-type: application/json' -d '{}' http://127.0.0.1:7788/api/agents/flight/restart >/dev/null 2>&1
for i in $(seq 1 30); do agent=$(pgrep -f '[s]leep 1234567' | head -1); [ -n "$agent" ] && break; sleep 1; done
echo "agent pid: ${agent:-none}"; tree agent
echo "=== 3. bootout by hand, timed, polled"
t0=$(ts); launchctl bootout "gui/$uid/$label" 2>&1; echo "bootout exit $? after $(python3 -c "print(round($(ts)-$t0,1))") s"
for i in $(seq 1 60); do launchctl print "gui/$uid/$label" >/dev/null 2>&1 || { echo "unloaded $(python3 -c "print(round($(ts)-$t0,1))") s after bootout"; break; }; [ $((i % 5)) = 0 ] && job "poll $i"; sleep 1; done
tree after-bootout
echo "agent still alive: $(kill -0 "${agent:-0}" 2>/dev/null && echo yes || echo no)"
echo "--- log tail"; tail -30 ~/Library/Logs/gonogo.log
echo "=== 4. install over a running install (the Director's case)"
gonogo service install --pty-host --port 7788 2>&1; echo "exit $?"
for i in $(seq 1 40); do health && break; sleep 1; done; health && echo healthy || echo NOT-healthy
tree running
t0=$(ts); gonogo service install --pty-host --port 7788 2>&1; echo "install-over exit $? after $(python3 -c "print(round($(ts)-$t0,1))") s"
job after-install-over; tree after-install-over
for i in $(seq 1 40); do health && break; sleep 1; done; health && echo healthy || echo NOT-healthy
echo "=== 5. reload with an agent"
curl -fsS -X POST -H "Authorization: Bearer $(cat ~/.gonogo/token)" -H 'content-type: application/json' -d '{}' http://127.0.0.1:7788/api/agents/flight/restart >/dev/null 2>&1
for i in $(seq 1 30); do agent=$(pgrep -f '[s]leep 1234567' | head -1); [ -n "$agent" ] && break; sleep 1; done
echo "agent pid: ${agent:-none}"; tree before-reload
gonogo reload 2>&1; echo "reload exit $?"
for i in $(seq 1 40); do sleep 1; health && break; done; health && echo healthy || echo NOT-healthy
tree after-reload; job after-reload
echo "agent survived: $( [ "$(pgrep -f '[s]leep 1234567' | head -1)" = "${agent:-x}" ] && echo yes || echo no)"
echo "=== 6. uninstall"
gonogo service uninstall 2>&1; echo "exit $?"; tree after-uninstall
echo "--- log tail"; tail -60 ~/Library/Logs/gonogo.log
exit 0
