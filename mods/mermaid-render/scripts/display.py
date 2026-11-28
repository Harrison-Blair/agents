"""Run the bundled Termaid MessageDisplay hook without installing packages."""
import sys
from pathlib import Path

if sys.version_info < (3, 9):
    sys.exit(1)

wheel = Path(__file__).resolve().parents[1] / "vendor" / "termaid-0.14.1-py3-none-any.whl"
sys.path.insert(0, str(wheel))
from termaid.claude_hook import run_claude_hook

sys.exit(run_claude_hook())
