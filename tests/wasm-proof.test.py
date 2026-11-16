"""Fault checks for release evidence; these do not run or certify Unreal."""
import copy
import importlib.util
from pathlib import Path
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts/verify-ward13-wasm.py"
spec = importlib.util.spec_from_file_location("wasm_release_proof", SCRIPT)
proof = importlib.util.module_from_spec(spec)
spec.loader.exec_module(proof)


class ReleaseEvidenceTests(unittest.TestCase):
    def setUp(self):
        self.packaged = {"Cutaway.wasm": "current-binary", "index.html": "current-page"}
        names = [*proof.GAMEPLAY_CHECKS, *proof.SAVE_FAULT_CHECKS]
        self.report = {"passed": True, "configuration": "Shipping", "manifestSha256": "hospital",
                       "requestedTier": "forward", "ranTier": "forward", "touchEmulated": False,
                       "actualEngineInput": True, "observerReadOnly": True, "bootVerified": True,
                       "errors": [], "stageFingerprints": self.packaged, "binarySha256": "current-binary",
                       "checks": [{"name": name, "passed": True} for name in names]
                                 + [{"name": "engine frame timing", "passed": True, "engineFPS": 59}]}
        self.report["count"] = len(self.report["checks"])

    def validate(self, report):
        return proof.validate_case(report, "forward", "desktop", "hospital", self.packaged)

    def test_complete_matching_case_is_accepted(self):
        self.assertEqual(self.validate(self.report)["case"], "forward-desktop")

    def test_old_binary_and_changed_packaged_file_are_rejected(self):
        report = copy.deepcopy(self.report)
        report["stageFingerprints"]["index.html"] = "old-page"
        with self.assertRaisesRegex(ValueError, "different packaged files"):
            self.validate(report)
        report = copy.deepcopy(self.report)
        report["binarySha256"] = "old-binary"
        with self.assertRaisesRegex(ValueError, "another Wasm binary"):
            self.validate(report)

    def test_renderer_fallback_cannot_certify_deferred(self):
        report = copy.deepcopy(self.report)
        report["requestedTier"] = "deferred"
        with self.assertRaisesRegex(ValueError, "requested renderer"):
            proof.validate_case(report, "deferred", "desktop", "hospital", self.packaged)

    def test_boot_only_or_partial_playthrough_is_rejected(self):
        report = copy.deepcopy(self.report)
        report["checks"] = [self.report["checks"][-1]]
        report["count"] = 1
        with self.assertRaisesRegex(ValueError, "did not exercise"):
            self.validate(report)

    def test_failed_actions_and_browser_errors_are_rejected(self):
        report = copy.deepcopy(self.report)
        report["checks"][0]["passed"] = False
        with self.assertRaisesRegex(ValueError, "failing checks"):
            self.validate(report)
        report = copy.deepcopy(self.report)
        report["errors"] = ["UE_RUN ERROR"]
        with self.assertRaisesRegex(ValueError, "browser errors"):
            self.validate(report)

    def test_stalled_engine_cannot_pass_on_successful_state_checks(self):
        report = copy.deepcopy(self.report)
        report["checks"][-1]["engineFPS"] = 1
        with self.assertRaisesRegex(ValueError, "frame timing"):
            self.validate(report)

    def test_desktop_events_cannot_certify_touch_controls(self):
        with self.assertRaisesRegex(ValueError, "wrong input type"):
            proof.validate_case(self.report, "forward", "controls", "hospital", self.packaged)

    def test_compression_cannot_bypass_expanded_web_size_limit(self):
        with self.assertRaisesRegex(ValueError, "500 MB total"):
            proof.validate_sizes({"index.html": 1000, "Cutaway.wasm": 199_000_000,
                                  "bc.ucas": 199_000_000, "astc.ucas": 110_000_000})

    def test_oversized_individual_file_or_nested_entry_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "200 MB per-file"):
            proof.validate_sizes({"index.html": 1000, "Cutaway.wasm": 200_000_000})
        with self.assertRaisesRegex(ValueError, "ZIP root"):
            proof.validate_sizes({"Wasm/index.html": 1000})


if __name__ == "__main__":
    unittest.main()
