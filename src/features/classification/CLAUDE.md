# Traps in `classification/`

What is not obvious here, beside the general traps in the CLAUDE.md of the repository.

## An essentia.js `VectorFloat` return value must be `.delete()`d, or WASM heap memory leaks silently with no error

essentia.js's `arrayToVector`/algorithm-call return fields typed `VectorFloat` (e.g. `RhythmExtractor2013`'s `ticks`/`estimates`/`bpmIntervals`, `OnsetRate`'s `onsets`) are embind-wrapped WASM-heap handles, not plain JS values — that's why `essentia.vectorToArray(...)` exists at all, to copy their contents into a real `Float32Array`. Letting a `VectorFloat` reference just go out of scope leaks its WASM-heap allocation for the rest of the session; the essentia instance itself is a `essentiaLoader.ts` module-level singleton reused across every call, and the worker holding it lives as long as the session, so a leak here compounds across every track a user uploads. Caught by `/code-review` on `RhythmAnalyser.ts` (spec 008 milestone 1, mawimbi#567) before it shipped: fixed by explicitly `.delete()`ing every vector handle created or returned from an algorithm call (the input signal vector _and_ every `VectorFloat` field of the result, including ones never read into the caller's output — `estimates`/`bpmIntervals` are discarded but still allocated) inside a `try`/`finally`. Any future essentia.js algorithm call that receives or returns a `VectorFloat`/`VectorVectorFloat` needs the same explicit deletion, checked deliberately rather than assumed safe because "it's just a return value."

## essentia's `FrameGenerator` drops silent frames

It leaves them out without a word, so frame counts no longer match the time, and a sparse recording of ten seconds comes out as "too short" (with pure silence, it throws a raw C++ exception number). `essentia.js-model`'s feature extractor uses it. `melSpectrogram.ts` therefore cuts its own frames and calls only `TensorflowInputMusiCNN`; for normal audio the result is identical to the library's.
