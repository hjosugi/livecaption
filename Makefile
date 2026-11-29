PYTHON ?= python3
UV ?= uv

.PHONY: backend test test-python test-js check

backend:
	$(UV) run --with-requirements backend/requirements.txt uvicorn backend.app:app --host 127.0.0.1 --port 8765

test: test-python test-js check

test-python:
	$(UV) run --with-requirements backend/requirements-test.txt python -m unittest discover -s backend/tests -t . -v

test-js:
	node --test tests/*.test.mjs

check:
	node -e "JSON.parse(require('fs').readFileSync('extension/manifest.json','utf8')); console.log('manifest ok')"
	node --check extension/background.js
	node --check extension/viewer.js
	node --check extension/overlay.js
	node --check extension/format.js
	node --check extension/settings.js
	node --check extension/translate.js
	node --check extension/pcm-worklet.js
