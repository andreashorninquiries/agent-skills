# Tasks

*Block 6 artifact. Small, ordered, independently verifiable. Each names the requirements
it satisfies and how it is proved.*

**T-01 is the acceptance tests, not the converter.** A pair that starts with the
converter spends Block 8 debugging instead of learning from it.

---

| # | Task | Requirements | Done when |
|---|---|---|---|
| T-01 | Write acceptance tests from the *falsifiable by* lines in `SPEC.md` | all | Every test fails, for the right reason |
| T-02 | Skeleton: open the acquisition, create the file, write `ONDE:FILETYPE` and `ONDE:VERSION` | — | `onde_check` fails on "no ONDE_DATASET", nothing else |
| T-03 | Component and coupling groups | R-01, R-02, R-03 | Their tests pass |
| T-04 | Probe group with the `ONDE_UT_ELEMENTS` accessory class | R-01, R-07, R-08 | `TYPE_TAGS` accepted by the checker |
| T-05 | Trajectory from the encoder | R-01, R-04, R-07 | Spacing and quaternion tests pass |
| T-06 | Geometric setup, wiring the references | R-07 | References resolve to the right classes |
| T-07 | One focal law per beam | R-01, R-05 | Zero-based and delay tests pass |
| T-08 | Phased-array setup and ultrasonic setup | R-06, R-09, R-10, R-11 | Allowed-value checks pass |
| T-09 | Amplitude dimension | R-12 | Scale survives the round trip |
| T-10 | Dataset with the raw array | R-13 | Lossless test passes; checker reports PASS |
| T-11 | Trace every `SPEC:` comment to a requirement | constitution §3 | No orphan comments |
| T-12 | *(stretch)* Automate T-11 as a test | plan §verification | It fails when a requirement is deleted |

## Order matters

T-03 through T-10 follow the dependency order in `PLAN.md`: a group can only be written
once everything it references exists. **Running the checker after every task is what makes
the errors readable** — it will report exactly the group you just wrote, instead of a
wall of failures at the end.
