# Temporary. It prints how the shell sees the path of this file. See the job windows-probe.
echo "0=$0"
echo "file=$([ -f "$0" ] && echo yes || echo no)"
echo "dirname=$(dirname "$0")"
echo "above=$(cd "$(dirname "$0")/.." && pwd -P)"
