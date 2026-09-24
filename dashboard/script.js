/* ============================================================
   Secret Guardian — SOC Dashboard Script
   ============================================================
   ARCHITECTURE
   ─────────────
   All UI components are driven by a single data object returned
   by DataService.fetch().  To switch from the local JSON file
   to a live Flask API / SQLite backend, you only need to change
   the URL constant below.

   DATA FLOW
   ─────────
   incidents.json  ──►  DataService.fetch()
        (or)                   │
   GET /api/dashboard  ──►     │
                               ▼
                        ┌─────────────┐
                        │  Renderer   │  ← Builds repo bar, KPIs,
                        │  functions  │     table, charts, timeline
                        └─────────────┘
                               │
                    ┌──────────┴──────────┐
                    │  FilterController   │  ← Search + status filter
                    │  ModalController    │  ← Row click → detail modal
                    └─────────────────────┘
   ============================================================ */

// ── Configuration ────────────────────────────────────────────
// BACKEND INTEGRATION POINT:
// Change DATA_URL to your Flask API endpoint when ready.
//   Local file:   './incidents.json'
//   Flask API:    'http://localhost:5000/api/dashboard'
//   Production:   '/api/dashboard'
const DATA_URL = './events.jsonl';

// How often to re-fetch data (ms).  Set to 0 to disable polling.
// BACKEND: Enable polling (e.g. 30000) when reading from a live API.
const POLL_INTERVAL = 10000;

// FALLBACK DATA: Used if opening index.html directly (file://) blocks the fetch request
const FALLBACK_DATA = {
  "repository": {
    "name": "secret-guardian",
    "owner": "team-sentinel",
    "branch": "main",
    "last_scan": "2026-09-18T16:45:00Z",
    "scanner_version": "1.3.0"
  },
  "metrics": {
    "secrets_detected": 15,
    "keys_rotated": 12,
    "avg_response_time_sec": 45,
    "success_rate_pct": 100.0
  },
  "incidents": [
    { "id": "INC-001", "commit_hash": "a1b2c3d", "secret_type": "AWS Access Key", "matched_string": "AKIAIOSFODNN7EXA****", "repository": "team-sentinel/secret-guardian", "branch": "feature/payments", "file": "config/aws-credentials.yml", "line": 12, "confidence": 0.98, "detected_at": "2026-09-18T10:15:00Z", "rotated_at": "2026-09-18T10:15:45Z", "key_id": "AKIAI7NEW1234ABCD567", "status": "rotated" },
    { "id": "INC-002", "commit_hash": "f4e5d6c", "secret_type": "GitHub PAT", "matched_string": "ghp_xYz12345678****", "repository": "team-sentinel/secret-guardian", "branch": "main", "file": "scripts/deploy.sh", "line": 34, "confidence": 0.95, "detected_at": "2026-09-18T11:05:12Z", "rotated_at": "2026-09-18T11:06:02Z", "key_id": "ghp_aBc0987654321zyxw", "status": "rotated" },
    { "id": "INC-003", "commit_hash": "b7a89c0", "secret_type": "Generic API Key", "matched_string": "api_key=\"wR5tK9mN****\"", "repository": "team-sentinel/secret-guardian", "branch": "dev", "file": "src/utils/config.js", "line": 7, "confidence": 0.72, "detected_at": "2026-09-18T13:45:00Z", "rotated_at": null, "key_id": null, "status": "detected" },
    { "id": "INC-004", "commit_hash": "c9d8e7f", "secret_type": "AWS Access Key", "matched_string": "AKIAI4REALKEY000****", "repository": "team-sentinel/secret-guardian", "branch": "main", "file": "terraform/main.tf", "line": 88, "confidence": 0.99, "detected_at": "2026-09-18T14:22:10Z", "rotated_at": "2026-09-18T14:22:55Z", "key_id": "AKIAI4NEWKEY999999ZZ", "status": "rotated" },
    { "id": "INC-005", "commit_hash": "e2f3a1b", "secret_type": "GitHub PAT", "matched_string": "ghp_dEfG56789012****", "repository": "team-sentinel/secret-guardian", "branch": "feature/auth", "file": ".env.production", "line": 3, "confidence": 0.96, "detected_at": "2026-09-18T15:10:33Z", "rotated_at": "2026-09-18T15:11:08Z", "key_id": "ghp_nEwT0ken987654321", "status": "rotated" },
    { "id": "INC-006", "commit_hash": "g6h7i8j", "secret_type": "AWS Access Key", "matched_string": "AKIAI9LEAKED0KEY****", "repository": "team-sentinel/secret-guardian", "branch": "hotfix/db", "file": "backend/db-connect.py", "line": 21, "confidence": 0.97, "detected_at": "2026-09-18T16:40:05Z", "rotated_at": null, "key_id": null, "status": "failed" },
    { "id": "INC-007", "commit_hash": "x9y8z7w", "secret_type": "Slack Token", "matched_string": "xoxb-1234567890-****", "repository": "team-sentinel/secret-guardian", "branch": "test/integration", "file": "tests/test_slack.py", "line": 42, "confidence": 0.23, "detected_at": "2026-09-18T17:15:00Z", "rotated_at": null, "key_id": null, "status": "rejected" }
  ],
  "activities": [
    { "type": "success", "message": "AWS key rotated successfully for commit a1b2c3d.", "timestamp": "2026-09-18T10:15:45Z" },
    { "type": "success", "message": "GitHub PAT rotated for commit f4e5d6c.", "timestamp": "2026-09-18T11:06:02Z" },
    { "type": "warning", "message": "Generic API key detected in src/utils/config.js — awaiting rotation.", "timestamp": "2026-09-18T13:45:00Z" },
    { "type": "success", "message": "AWS key rotated for commit c9d8e7f.", "timestamp": "2026-09-18T14:22:55Z" },
    { "type": "success", "message": "GitHub PAT rotated for commit e2f3a1b.", "timestamp": "2026-09-18T15:11:08Z" },
    { "type": "danger", "message": "Rotation FAILED for commit g6h7i8j — manual intervention required.", "timestamp": "2026-09-18T16:40:05Z" },
    { "type": "info", "message": "Weekly secret scan completed — 15 issues found across 8 repos.", "timestamp": "2026-09-17T09:00:00Z" }
  ]
};

// ── Data Model (JSDoc) ──────────────────────────────────────
// The backend team (Phase 2/3) should output data matching
// these shapes.  The dashboard expects exactly this structure
// from incidents.json or the API response.

/**
 * @typedef {Object} Repository
 * @property {string} name             - Repo name (e.g. "secret-guardian")
 * @property {string} owner            - Org or user (e.g. "team-sentinel")
 * @property {string} branch           - Default/scanned branch
 * @property {string} last_scan        - ISO 8601 timestamp of last scan
 * @property {string} scanner_version  - Scanner version string
 */

/**
 * @typedef {Object} Metrics
 * @property {number} secrets_detected
 * @property {number} keys_rotated
 * @property {number} avg_response_time_sec
 * @property {number} success_rate_pct
 */

/**
 * @typedef {Object} Incident
 * @property {string}      id               - "INC-001"
 * @property {string}      commit_hash      - Short SHA
 * @property {string}      secret_type      - "AWS Access Key" | "GitHub PAT" | "Generic API Key"
 * @property {string}      matched_string   - Masked preview
 * @property {string}      repository       - Full repo path "owner/name"
 * @property {string}      branch           - Branch where secret was found
 * @property {string}      file             - Repo-relative file path
 * @property {number}      line             - Line number in the file
 * @property {string}      confidence       - "high" | "medium" | "low"
 * @property {number}      confidence_score - 0.0–1.0
 * @property {string}      detected_at      - ISO 8601
 * @property {string|null} rotated_at       - ISO 8601 or null
 * @property {string|null} key_id           - Replacement key or null
 * @property {string}      status           - "detected" | "rotated" | "failed" | "rejected"
 */

/**
 * @typedef {Object} Activity
 * @property {string} type      - "success" | "warning" | "danger" | "info"
 * @property {string} message
 * @property {string} timestamp - ISO 8601
 */

/**
 * @typedef {Object} DashboardPayload
 * @property {Repository}  repository
 * @property {Metrics}     metrics
 * @property {Incident[]}  incidents
 * @property {Activity[]}  activities
 */


// ══════════════════════════════════════════════════════════════
//  DATA SERVICE — single point of data access
// ══════════════════════════════════════════════════════════════
const DataService = {

    /** @returns {Promise<DashboardPayload>} */
    async fetch() {
        // BACKEND INTEGRATION POINT:
        // When Flask API is ready, this fetch call works as-is.
        // Just change DATA_URL above.
        try {
            // Cache-busting: plain static-file servers (and some browsers)
            // aggressively cache repeated GETs to the same URL, which would
            // make polling silently return stale data. Appending a unique
            // query param forces a fresh network request every time, and
            // { cache: 'no-store' } tells the browser not to use its cache
            // even if the server doesn't send proper cache-control headers.
            const bustUrl = DATA_URL + (DATA_URL.includes('?') ? '&' : '?') + '_=' + Date.now();
            const response = await fetch(bustUrl, { cache: 'no-store' });
            if (!response.ok) {
                throw new Error(`Data fetch failed: ${response.status} ${response.statusText}`);
            }

            // JSONL SUPPORT: If loading a .jsonl file (line-delimited JSON),
            // parse each line as a separate incident object.
            if (DATA_URL.endsWith('.jsonl')) {
                const text = await response.text();
                const incidents = text.trim().split('\n')
                    .filter(line => line.trim())
                    .map(line => JSON.parse(line));
                return { incidents, metrics: null, repository: null, activities: [] };
            }

            const data = await response.json();
            
            // BACKEND SAFETY: If the API just returns a flat array of incidents,
            // gracefully wrap it into our expected payload structure.
            if (Array.isArray(data)) {
                return { incidents: data, metrics: null, repository: null, activities: [] };
            }
            return data;
        } catch (error) {
            console.warn("[SecretGuardian] Network fetch failed (CORS or file:// protocol). Using embedded fallback data.", error);
            return FALLBACK_DATA;
        }
    },

    /**
     * Compute KPI metrics from the raw incidents array.
     * Used when the backend (e.g. events.jsonl) doesn't provide
     * a pre-computed metrics object.
     * @param {Incident[]} incidents
     */
    computeMetrics(incidents) {
        const detected = incidents.length;
        const rotated = incidents.filter(i => i.status === 'rotated');

        let avgResponseSec = 0;
        if (rotated.length) {
            const totalSec = rotated.reduce((sum, i) => {
                if (!i.detected_at || !i.rotated_at) return sum;
                const d = new Date(i.detected_at).getTime();
                const r = new Date(i.rotated_at).getTime();
                if (isNaN(d) || isNaN(r)) return sum;
                return sum + Math.max(0, (r - d) / 1000);
            }, 0);
            avgResponseSec = Math.round(totalSec / rotated.length);
        }

        // Success rate: of everything that wasn't just "detected" and
        // still pending, how much ended in "rotated" vs "failed"/"rejected".
        const resolved = incidents.filter(i => i.status !== 'detected');
        const successRate = resolved.length
            ? Math.round((rotated.length / resolved.length) * 1000) / 10
            : 0;

        return {
            secrets_detected: detected,
            keys_rotated: rotated.length,
            avg_response_time_sec: avgResponseSec,
            success_rate_pct: successRate
        };
    },
        deriveActivities(incidents, limit = 15) {
        const sorted = [...incidents].sort((a, b) => {
            const ta = a.detected_at ? new Date(a.detected_at).getTime() : 0;
            const tb = b.detected_at ? new Date(b.detected_at).getTime() : 0;
            return tb - ta;
        });
        const typeMap = { rotated: 'success', detected: 'warning', failed: 'danger', rejected: 'info' };
        const msgMap = {
            rotated:  (i) => `${i.secret_type || 'Secret'} rotated for commit ${(i.commit_hash||'').slice(0,10)}.`,
            detected: (i) => `${i.secret_type || 'Secret'} detected in ${i.file || 'a file'} — awaiting rotation.`,
            failed:   (i) => `Rotation FAILED for commit ${(i.commit_hash||'').slice(0,10)}.`,
            rejected: (i) => `${i.secret_type || 'Secret'} rejected — not on allowlist.`
        };
        return sorted.slice(0, limit).map(inc => ({
            type: typeMap[inc.status] || 'info',
            message: (msgMap[inc.status] || (() => 'Event recorded.'))(inc),
            timestamp: inc.rotated_at || inc.detected_at
        }));
    },

    /**
     * Derive aggregated counts from the incidents array.
     * @param {Incident[]} incidents
     */
    aggregate(incidents) {
        const statusCounts = {};
        const typeCounts   = {};

        incidents.forEach(inc => {
            const rawStatus = inc.status || 'failed'; // Guard against null
            const status = rawStatus.charAt(0).toUpperCase() + rawStatus.slice(1);
            statusCounts[status] = (statusCounts[status] || 0) + 1;

            const type = inc.secret_type || 'Unknown';
            typeCounts[type] = (typeCounts[type] || 0) + 1;
        });

        return { statusCounts, typeCounts };
    }
};


// ══════════════════════════════════════════════════════════════
//  GLOBAL STATE — holds the full incident array for filtering
// ══════════════════════════════════════════════════════════════
let allIncidents   = [];
let activeFilter   = 'all';
let searchQuery    = '';


// ══════════════════════════════════════════════════════════════
//  UTILITY HELPERS
// ══════════════════════════════════════════════════════════════

/** Escape HTML entities to prevent XSS when injecting via innerHTML */
const escapeHtml = (str) => {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

const formatTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleTimeString('en-US', {
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
};

const formatDateTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) +
           ' ' + d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false });
};

const formatFullDateTime = (iso) => {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-US', {
        year: 'numeric', month: 'short', day: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
};

const calcElapsed = (start, end) => {
    if (!start || !end) return '—';
    const s = new Date(start);
    const e = new Date(end);
    if (isNaN(s.getTime()) || isNaN(e.getTime())) return '—';
    const sec = Math.round((e - s) / 1000);
    if (sec < 0) return '—';
    return sec < 60 ? `${sec}s` : `${Math.floor(sec / 60)}m ${sec % 60}s`;
};

const truncate = (str, len = 12) =>
    str && str.length > len ? str.substring(0, len) + '…' : (str || '—');


// ── Animated Counter ─────────────────────────────────────────
function animateCounter(el, target, suffix = '', duration = 1800) {
    const start = performance.now();
    const step = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = Math.round(eased * target) + suffix;
        if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}


// ── Live Clock ───────────────────────────────────────────────
function startClock() {
    const el = document.getElementById('live-clock');
    if (!el) return;
    const tick = () => {
        el.textContent = new Date().toLocaleTimeString('en-US', {
            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
        });
    };
    tick();
    setInterval(tick, 1000);
}


// ── Chart.js Defaults ────────────────────────────────────────
function setChartDefaults() {
    Chart.defaults.color       = '#94a3b8';
    Chart.defaults.borderColor = 'rgba(255,255,255,0.04)';
    Chart.defaults.font.family = "'Inter', sans-serif";
}


// ── Chart Instances (for re-rendering on data refresh) ───────
let statusChartInstance = null;
let typeChartInstance   = null;


// ══════════════════════════════════════════════════════════════
//  RENDERERS
// ══════════════════════════════════════════════════════════════

/** Populate the repository information bar.
 *  BACKEND: Data comes from incidents.json → repository{}
 */
function renderRepoInfo(repo) {
    if (!repo) return;
    document.getElementById('repo-name').textContent        = `${repo.owner}/${repo.name}`;
    document.getElementById('repo-branch').textContent       = repo.branch;
    document.getElementById('repo-last-scan').textContent    = formatFullDateTime(repo.last_scan);
    document.getElementById('repo-scanner-ver').textContent  = `v${repo.scanner_version}`;
}


/** Populate the four KPI metric cards. */
function renderKPIs(metrics) {
    if (!metrics) metrics = {};
    animateCounter(document.getElementById('metric-detected'), metrics.secrets_detected || 0);
    animateCounter(document.getElementById('metric-rotated'),  metrics.keys_rotated || 0);
    animateCounter(document.getElementById('metric-response'), metrics.avg_response_time_sec || 0, 's');
    animateCounter(document.getElementById('metric-success'),  metrics.success_rate_pct || 0, '%');

    const fill = document.getElementById('gauge-fill');
    if (fill) {
        setTimeout(() => {
            fill.setAttribute('stroke-dasharray', `${metrics.success_rate_pct || 0}, 100`);
        }, 400);
    }
}


/**
 * Build the rotation log table from the given incidents.
 * Called on initial load AND whenever search/filter changes.
 * @param {Incident[]} incidents - filtered subset to display
 */
function renderTable(incidents) {
    incidents = incidents || [];

    // Newest first
    incidents = [...incidents].sort((a, b) => {
        const ta = a.detected_at ? new Date(a.detected_at).getTime() : 0;
        const tb = b.detected_at ? new Date(b.detected_at).getTime() : 0;
        return tb - ta;
    });

    const tbody    = document.getElementById('incident-table-body');
    const skeleton = document.getElementById('table-skeleton');
    const empty    = document.getElementById('empty-table');
    const table    = document.getElementById('rotation-table');
    const countEl  = document.getElementById('log-count');

    // Remove skeleton on first render
    if (skeleton) skeleton.remove();

    tbody.innerHTML = '';

    // Show empty state or no-results
    if (!incidents.length) {
        if (activeFilter === 'all' && searchQuery === '') {
            // True empty — no incidents at all
            table.classList.add('d-none');
            empty.classList.remove('d-none');
        } else {
            // No results for current filter/search
            table.classList.remove('d-none');
            empty.classList.add('d-none');
            const tr = document.createElement('tr');
            tr.className = 'no-results-row';
            tr.innerHTML = `<td colspan="7">No incidents match the current filter.</td>`;
            tbody.appendChild(tr);
        }
        countEl.textContent = allIncidents.length
            ? `0 of ${allIncidents.length}`
            : '0 entries';
        return;
    }

    table.classList.remove('d-none');
    empty.classList.add('d-none');
    countEl.textContent = incidents.length === allIncidents.length
        ? `${incidents.length} entries`
        : `${incidents.length} of ${allIncidents.length}`;

    const badgeMap = {
        rotated:  { cls: 'badge-rotated',  label: 'Rotated' },
        detected: { cls: 'badge-detected', label: 'Detected' },
        failed:   { cls: 'badge-failed',   label: 'Failed' },
        rejected: { cls: 'badge-rejected', label: 'Rejected' }
    };

    incidents.forEach((inc, i) => {
        const tr = document.createElement('tr');
        // Cap animation delay at 20 rows to avoid sluggishness on large datasets
        tr.style.animationDelay = `${Math.min(i, 20) * .05}s`;
        // Store reference to the incident for the modal
        tr.dataset.incidentId = inc.id || '';

        const badge = badgeMap[inc.status] || badgeMap.failed;

        tr.innerHTML = `
            <td><span class="mono commit-link">${escapeHtml(inc.commit_hash) || '—'}</span></td>
            <td>
                <div style="font-weight:600">${escapeHtml(inc.secret_type) || 'Unknown'}</div>
                <div class="secret-preview mono">${escapeHtml(truncate(inc.matched_string, 18))}</div>
            </td>
            <td class="mono">${formatTime(inc.detected_at)}</td>
            <td class="mono">${formatTime(inc.rotated_at)}</td>
            <td class="mono key-new">${escapeHtml(truncate(inc.key_id, 14))}</td>
            <td class="mono">${calcElapsed(inc.detected_at, inc.rotated_at)}</td>
            <td>
                <span class="soc-badge ${badge.cls}">
                    <span class="soc-badge-dot"></span>${badge.label}
                </span>
            </td>
        `;

        // Click handler → open detail modal
        tr.addEventListener('click', () => openIncidentModal(inc));

        tbody.appendChild(tr);
    });
}


/** Build the live-feed timeline. */
function renderTimeline(activities) {
    const container = document.getElementById('activity-timeline');
    const skeleton  = document.getElementById('timeline-skeleton');
    const empty     = document.getElementById('empty-timeline');

    if (skeleton) skeleton.remove();

    // Always reset both states before deciding which to show
    container.innerHTML = '';
    empty.classList.add('d-none');

    if (!activities || !activities.length) {
        empty.classList.remove('d-none');
        return;
    }

    const dotMap = { success: 'dot-green', warning: 'dot-amber', danger: 'dot-red', info: 'dot-cyan' };

    activities.forEach((a, i) => {
        const div = document.createElement('div');
        div.className = 'tl-item';
        div.style.animationDelay = `${i * .1}s`;

        div.innerHTML = `
            <div class="tl-dot ${dotMap[a.type] || 'dot-cyan'}"></div>
            <div class="tl-content">
                <div class="tl-time">${formatDateTime(a.timestamp)}</div>
                <p class="tl-msg">${a.message}</p>
            </div>
        `;
        container.appendChild(div);
    });
}


/** Render the status doughnut chart. */
function renderStatusChart(statusCounts) {
    const canvas = document.getElementById('statusChart');
    const empty  = document.getElementById('empty-status-chart');
    const labels = Object.keys(statusCounts);
    const data   = Object.values(statusCounts);

    if (!labels.length) {
        canvas.classList.add('d-none');
        empty.classList.remove('d-none');
        return;
    }

    const colorMap = { Rotated: '#22c55e', Detected: '#f59e0b', Failed: '#ef4444', Rejected: '#a78bfa' };
    const colours  = labels.map(l => colorMap[l] || '#64748b');

    // Ensure canvas is visible (may have been hidden by a previous empty state)
    canvas.classList.remove('d-none');
    empty.classList.add('d-none');

    if (statusChartInstance) statusChartInstance.destroy();

    statusChartInstance = new Chart(canvas.getContext('2d'), {
        type: 'doughnut',
        data: {
            labels,
            datasets: [{
                data,
                backgroundColor: colours,
                borderWidth: 0,
                spacing: 3,
                hoverOffset: 12
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            cutout: '72%',
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: { padding: 18, usePointStyle: true, pointStyleWidth: 10, font: { size: 12, weight: 500 } }
                },
                tooltip: {
                    backgroundColor: 'rgba(14,18,27,0.95)',
                    borderColor: 'rgba(56,189,248,0.15)',
                    borderWidth: 1,
                    titleFont: { weight: 700 },
                    padding: 12,
                    cornerRadius: 8
                }
            },
            animation: { animateRotate: true, duration: 1200, easing: 'easeOutQuart' }
        }
    });
}


/** Render the secret-types bar chart. (UNCHANGED) */
function renderTypeChart(typeCounts) {
    const canvas = document.getElementById('typeChart');
    const empty  = document.getElementById('empty-type-chart');
    const labels = Object.keys(typeCounts);
    const data   = Object.values(typeCounts);

    if (!labels.length) {
        canvas.classList.add('d-none');
        empty.classList.remove('d-none');
        return;
    }

    // Ensure canvas is visible (may have been hidden by a previous empty state)
    canvas.classList.remove('d-none');
    empty.classList.add('d-none');

    if (typeChartInstance) typeChartInstance.destroy();

    typeChartInstance = new Chart(canvas.getContext('2d'), {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: 'Secrets Detected',
                data,
                backgroundColor: (ctx) => {
                    const g = ctx.chart.ctx.createLinearGradient(0, 0, 0, 300);
                    g.addColorStop(0, 'rgba(56,189,248,0.65)');
                    g.addColorStop(1, 'rgba(167,139,250,0.25)');
                    return g;
                },
                borderColor: 'rgba(56,189,248,0.5)',
                borderWidth: 1,
                borderRadius: 6,
                borderSkipped: false,
                barPercentage: 0.2,
                categoryPercentage: 0.4
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: 'rgba(14,18,27,0.95)',
                    borderColor: 'rgba(56,189,248,0.15)',
                    borderWidth: 1,
                    titleFont: { weight: 700 },
                    padding: 12,
                    cornerRadius: 8
                }
            },
            scales: {
                y: { beginAtZero: true, grid: { color: 'rgba(255,255,255,0.03)' }, ticks: { font: { size: 11 }, stepSize: 2 } },
                x: { grid: { display: false }, ticks: { font: { size: 11 } } }
            },
            animation: { duration: 1400, easing: 'easeOutQuart' }
        }
    });
}


// ══════════════════════════════════════════════════════════════
//  FILTER CONTROLLER — search + status filter
// ══════════════════════════════════════════════════════════════

/**
 * Returns the filtered subset of allIncidents based on the
 * active status filter and search query.
 */
function getFilteredIncidents() {
    return allIncidents.filter(inc => {
        // Status filter
        if (activeFilter !== 'all' && inc.status !== activeFilter) {
            return false;
        }
        // Search filter — match against commit, secret_type, file,
        // matched_string, repository, branch, id
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            const searchable = [
                inc.id, inc.commit_hash, inc.secret_type,
                inc.file, inc.matched_string,
                inc.repository, inc.branch
            ].filter(Boolean).join(' ').toLowerCase();
            if (!searchable.includes(q)) return false;
        }
        return true;
    });
}

/** Re-render the table with current filters applied. */
function applyFilters() {
    renderTable(getFilteredIncidents());
}

/** Wire up search input and filter buttons. */
function initFilterController() {
    // Search input — debounced
    const searchInput = document.getElementById('table-search');
    let debounceTimer;
    searchInput.addEventListener('input', (e) => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
            searchQuery = e.target.value.trim();
            applyFilters();
        }, 250);
    });

    // Filter buttons
    const filterBtns = document.querySelectorAll('#status-filters .filter-btn');
    filterBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            filterBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            activeFilter = btn.dataset.filter;
            applyFilters();
        });
    });
}


// ══════════════════════════════════════════════════════════════
//  MODAL CONTROLLER — incident detail popup
// ══════════════════════════════════════════════════════════════

/**
 * Opens the Bootstrap modal and populates it with full incident data.
 * BACKEND INTEGRATION POINT:
 * Could optionally fetch GET /api/incidents/:id for richer data.
 * @param {Incident} inc
 */
function openIncidentModal(inc) {
    // Populate modal fields (all with null guards)
    document.getElementById('modal-inc-id').textContent    = inc.id || '—';
    document.getElementById('modal-commit').textContent    = inc.commit_hash || '—';
    document.getElementById('modal-type').textContent      = inc.secret_type || '—';
    document.getElementById('modal-matched').textContent   = inc.matched_string || '—';
    document.getElementById('modal-repo').textContent      = inc.repository || '—';
    document.getElementById('modal-branch').textContent    = inc.branch || '—';
    document.getElementById('modal-file').textContent      = inc.file || '—';
    document.getElementById('modal-line').textContent      = inc.line ?? '—';
    document.getElementById('modal-detected').textContent  = formatFullDateTime(inc.detected_at);
    document.getElementById('modal-rotated').textContent   = formatFullDateTime(inc.rotated_at);
    document.getElementById('modal-keyid').textContent     = inc.key_id || '—';
    document.getElementById('modal-elapsed').textContent   = calcElapsed(inc.detected_at, inc.rotated_at);

    // Confidence badge — handles both number (0.95) and string ("high") formats
    const confEl = document.getElementById('modal-confidence');
    let confLevel, confPct;

    if (typeof inc.confidence === 'number') {
        // Backend sends numeric confidence (0.0–1.0) per official schema
        confPct = (inc.confidence * 100).toFixed(0);
        confLevel = inc.confidence >= 0.8 ? 'high' : inc.confidence >= 0.5 ? 'medium' : 'low';
    } else if (typeof inc.confidence === 'string') {
        // Legacy: confidence as "high"/"medium"/"low" string
        confLevel = inc.confidence;
        confPct = inc.confidence_score != null ? (inc.confidence_score * 100).toFixed(0) : null;
    } else {
        confLevel = 'high';
        confPct = null;
    }

    const confSuffix = confPct != null ? ` (${confPct}%)` : '';
    confEl.innerHTML = `<span class="confidence-badge confidence-${confLevel}">${confLevel}${confSuffix}</span>`;

    // Status badge
    const statusEl = document.getElementById('modal-status');
    const badgeMap = {
        rotated:  { cls: 'badge-rotated',  label: 'Rotated' },
        detected: { cls: 'badge-detected', label: 'Detected' },
        failed:   { cls: 'badge-failed',   label: 'Failed' },
        rejected: { cls: 'badge-rejected', label: 'Rejected' }
    };
    const badge = badgeMap[inc.status] || badgeMap.failed;
    statusEl.innerHTML = `<span class="soc-badge ${badge.cls}"><span class="soc-badge-dot"></span>${badge.label}</span>`;

    // Show modal
    const modal = new bootstrap.Modal(document.getElementById('incidentModal'));
    modal.show();
}


// ══════════════════════════════════════════════════════════════
//  ERROR HANDLING
// ══════════════════════════════════════════════════════════════
function showError(msg) {
    document.querySelectorAll('.error-banner').forEach(e => e.remove());
    const banner = document.createElement('div');
    banner.className = 'error-banner';
    banner.innerHTML = `<i class="bi bi-exclamation-octagon me-2"></i>${msg}`;
    document.body.appendChild(banner);
    setTimeout(() => banner.remove(), 8000);
}


// ══════════════════════════════════════════════════════════════
//  BOOT SEQUENCE
// ══════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', async () => {
    setChartDefaults();
    startClock();
    initFilterController();

    try {
        // ── Fetch data from the single JSON source ──
        // BACKEND INTEGRATION POINT:
        // This single fetch returns all dashboard data.
        // Replace DATA_URL with your Flask endpoint.
            // Static repo info — events.jsonl doesn't carry this, so hardcode it

        const data = await DataService.fetch();

        // ── Store incidents globally for filter/search ──
        allIncidents = data.incidents || [];

        renderRepoInfo({
            name: 'openday-secrets-detection',
            owner: 'saivignesh22',
            branch: 'main',
            last_scan: allIncidents.length
            ? allIncidents.reduce((latest, i) =>
            (i.detected_at && (!latest || new Date(i.detected_at) > new Date(latest))) ? i.detected_at : latest, null)
            : new Date().toISOString(),
        scanner_version: '1.0.0'
    });

        // ── Derive chart aggregations from raw incidents ──
        const { statusCounts, typeCounts } = DataService.aggregate(allIncidents);

        // ── Fill in metrics ourselves when the backend didn't send any
        //    (this is always the case for the raw events.jsonl feed) ──
        const metrics = data.metrics || DataService.computeMetrics(allIncidents);

        // ── Hide loading overlay ──
        document.getElementById('loading-overlay').classList.add('hidden');

        // ── Render every component ──
        renderRepoInfo(data.repository);
        renderKPIs(metrics);
        renderTable(allIncidents);
        const activities = (data.activities && data.activities.length) ? data.activities : DataService.deriveActivities(allIncidents);
        renderTimeline(activities);
        renderStatusChart(statusCounts);
        renderTypeChart(typeCounts);

    } catch (err) {
        console.error('[SecretGuardian] Data load error:', err);
        document.getElementById('loading-overlay').classList.add('hidden');
        showError('Failed to load dashboard data. Check the console for details.');
    }

    // ── Optional: Polling for live updates ──
    // BACKEND INTEGRATION POINT:
    // Set POLL_INTERVAL > 0 when your Flask API is serving live data.
    if (POLL_INTERVAL > 0) {
        setInterval(async () => {
            try {
                const data = await DataService.fetch();
                allIncidents = data.incidents || [];
                const { statusCounts, typeCounts } = DataService.aggregate(allIncidents);
                const metrics = data.metrics || DataService.computeMetrics(allIncidents);
                renderRepoInfo({
                    name: 'openday-secrets-detection',
                    owner: 'saivignesh22',
                    branch: 'main',
                    last_scan: allIncidents.length
                    ? allIncidents.reduce((latest, i) =>
                        (i.detected_at && (!latest || new Date(i.detected_at) > new Date(latest))) ? i.detected_at : latest, null)
                    : new Date().toISOString(),
                scanner_version: '1.0.0'
        });
                renderKPIs(metrics);
                applyFilters();    // Re-render table respecting current filter/search
                const activities = (data.activities && data.activities.length) ? data.activities : DataService.deriveActivities(allIncidents);
                renderTimeline(activities);
                renderStatusChart(statusCounts);
                renderTypeChart(typeCounts);
            } catch (err) {
                console.warn('[SecretGuardian] Polling error:', err);
            }
        }, POLL_INTERVAL);
    }
});
