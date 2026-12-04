# Temporary. It records the shell that runs this file. See the job windows-probe.
out="${PROBE_OUT:-probe.log}"
{
  echo "== ${PROBE_LABEL:-no label}"
  echo "0=$0"
  echo "flags=$-"
  echo "BASH_VERSION=${BASH_VERSION:-}"
  echo "BASH=${BASH:-}"
  echo "uname=$(uname -s 2>&1)"
  echo "uname-a=$(uname -a 2>&1)"
  echo "tty0=$([ -t 0 ] && echo yes || echo no) tty1=$([ -t 1 ] && echo yes || echo no)"
  echo "cmdline=$(tr '\0' ' ' </proc/$$/cmdline 2>&1)"
  echo "parent=$(tr '\0' ' ' </proc/$PPID/cmdline 2>&1)"
  echo "login=$(shopt -q login_shell 2>/dev/null && echo yes || echo no)"
  echo "PATH=$PATH"
  echo "HOME=$HOME"
  echo "pwd=$(pwd 2>&1)"
  echo "HISTFILE=${HISTFILE:-}"
  for tool in sh bash dirname cygpath sed python3 python git cmd powershell; do
    echo "tool $tool=$(command -v "$tool" 2>&1)"
  done
  echo "python3-runs=$(python3 -c 'import sys; print(sys.version.split()[0])' 2>&1)"
  echo "python-runs=$(python -c 'import sys; print(sys.version.split()[0])' 2>&1)"
} >>"$out" 2>&1
echo "probe-done ${PROBE_LABEL:-no label}"
