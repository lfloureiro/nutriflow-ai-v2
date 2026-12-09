import importlib.util
import unittest
from pathlib import Path

module = importlib.util.spec_from_file_location(
    "gate", Path(__file__).parents[1] / "check_codeql.py"
)
gate = importlib.util.module_from_spec(module)
module.loader.exec_module(gate)


class CodeQLGateTests(unittest.TestCase):
    def report(self, score, *, results=True):
        return {
            "runs": [
                {
                    "tool": {
                        "driver": {
                            "rules": [
                                {
                                    "id": "security/test",
                                    "properties": {"security-severity": score},
                                }
                            ]
                        }
                    },
                    "results": [{"ruleId": "security/test"}] if results else [],
                }
            ]
        }

    def test_high_and_critical_findings_block(self):
        for score in ["7.0", "9.8", 10]:
            self.assertEqual(len(gate.high_findings(self.report(score))), 1)

    def test_lower_severities_remain_reported_but_do_not_block(self):
        self.assertEqual(gate.high_findings(self.report("6.9")), [])

    def test_rules_without_actual_findings_do_not_block(self):
        self.assertEqual(gate.high_findings(self.report("9.8", results=False)), [])

    def test_invalid_security_severity_is_not_silently_accepted(self):
        with self.assertRaises(ValueError):
            gate.high_findings(self.report("unknown"))
