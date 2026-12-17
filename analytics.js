/* ESL Plus — Weekly Lab analytics (shared by the manager panel and, later, the student "Gelişimim" page).
   Input rows = official first attempts from the lab results Sheet:
   { weekId, email, name, teacher, package, onTime, scores:{v1,v2,g,r,w,l}, total, spentMin,
     skills:{tfng,rmcq,rgap,lmcq,ldetail,spell,retention}, items:"V1:... V2:... G:... R:... W:... L:... RV:..", wrongWords:[...] } */
(function (root) {
  var SECTIONS = [
    { k: "v1", name: "Vocabulary 1 · Definition (Tanım)", max: 10 }, { k: "v2", name: "Vocabulary 2 · Synonym (Eşanlam)", max: 10 },
    { k: "g", name: "Grammar", max: 10 }, { k: "r", name: "Reading", max: 25 },
    { k: "w", name: "Writing", max: 20 }, { k: "l", name: "Listening", max: 25 }
  ];
  var SKILLS = [
    { k: "tfng", name: "Reading · True/False/Not Given" }, { k: "rmcq", name: "Reading · çoktan seçmeli" },
    { k: "rgap", name: "Reading · boşluk doldurma" }, { k: "lmcq", name: "Listening · çoktan seçmeli" },
    { k: "ldetail", name: "Listening · detay" }, { k: "spell", name: "Spelling" }, { k: "retention", name: "Kelime hatırlama (tekrar)" }
  ];
  var CODE_NAMES = { V1: "Vocabulary 1 · Definition (Tanım)", V2: "Vocabulary 2 · Synonym (Eşanlam)", G: "Grammar", R: "Reading", W: "Writing", L: "Listening", RV: "Tekrar kelimesi" };

  function avg(a) { a = a.filter(function (x) { return x !== null && x !== undefined && !isNaN(x); }); return a.length ? a.reduce(function (s, x) { return s + x; }, 0) / a.length : null; }
  function round(x) { return x === null ? null : Math.round(x); }
  function round1(x) { return x === null || x === undefined ? null : Math.round(x * 10) / 10; }
  function uniq(a) { var s = {}; return a.filter(function (x) { if (s[x]) return false; s[x] = 1; return true; }); }
  function byWeek(rows) { var m = {}; rows.forEach(function (r) { (m[r.weekId] = m[r.weekId] || []).push(r); }); return m; }

  function sectionPct(rows) {
    return SECTIONS.map(function (s) { return { k: s.k, name: s.name, pct: round(avg(rows.map(function (r) { return r.scores[s.k] / s.max * 100; }))) }; });
  }
  function skillPct(rows) {
    return SKILLS.map(function (s) { return { k: s.k, name: s.name, pct: round(avg(rows.map(function (r) { return r.skills[s.k]; }))) }; });
  }

  // Summary of a set of rows over the given weeks; roster = students expected to take part
  function summary(rows, weeks, roster) {
    var studentWeeks = roster.length * weeks.length;
    return {
      results: rows.length,
      students: uniq(rows.map(function (r) { return r.email; })).length,
      participation: studentWeeks ? round(rows.length / studentWeeks * 100) : null,
      avgTotal: round(avg(rows.map(function (r) { return r.total; }))),
      onTime: rows.length ? round(rows.filter(function (r) { return r.onTime; }).length / rows.length * 100) : null,
      avgMin: round(avg(rows.map(function (r) { return r.spentMin; })))
    };
  }

  function trend(rows, weeks) {
    var m = byWeek(rows);
    return weeks.map(function (w) { var R = m[w.id] || []; return { id: w.id, label: w.short, n: R.length, avg: round(avg(R.map(function (r) { return r.total; }))) }; });
  }

  // Groups (teacher or package): students, participation, average, change from first to last week with results
  function groups(rows, weeks, rosterRows, key) {
    var names = uniq(rosterRows.map(function (s) { return s[key]; })).sort(function (a, b) { return a.localeCompare(b, "tr"); });
    return names.map(function (n) {
      var R = rows.filter(function (r) { return r[key] === n; }), roster = rosterRows.filter(function (s) { return s[key] === n; });
      var t = trend(R, weeks).filter(function (x) { return x.avg !== null; });
      return { name: n, students: roster.length, participation: summary(R, weeks, roster).participation, avgTotal: round(avg(R.map(function (r) { return r.total; }))),
        change: t.length > 1 ? round1(t[t.length - 1].avg - t[0].avg) : null, results: R.length };
    });
  }

  function missedWords(rows, limit) {
    var c = {};
    rows.forEach(function (r) { uniq(r.wrongWords || []).forEach(function (w) { c[w] = (c[w] || 0) + 1; }); });
    return Object.keys(c).map(function (w) { return { word: w, n: c[w] }; }).sort(function (a, b) { return b.n - a.n || a.word.localeCompare(b.word); }).slice(0, limit || 10);
  }

  // Per-question correct rate from the item codes ("R:101111011")
  function questions(rows) {
    var stat = {};
    rows.forEach(function (r) {
      String(r.items || "").split(/\s+/).forEach(function (part) {
        var m = part.match(/^([A-Z0-9]+):([01]+)$/); if (!m || m[1] === "RV") return;
        m[2].split("").forEach(function (b, i) { var id = m[1] + ":" + (i + 1); stat[id] = stat[id] || { sec: m[1], no: i + 1, ok: 0, n: 0 }; stat[id].n++; if (b === "1") stat[id].ok++; });
      });
    });
    return Object.keys(stat).map(function (k) { var s = stat[k]; return { sec: s.sec, section: CODE_NAMES[s.sec] || s.sec, no: s.no, n: s.n, pct: Math.round(s.ok / s.n * 100) }; })
      .sort(function (a, b) { return a.pct - b.pct; });
  }

  // Grammar success per week's structure and per rule (tag), across all weeks, from the G item codes
  function grammarTopics(rows, weeks, meta) {
    var topics = [], tags = {};
    weeks.forEach(function (w) {
      var g = (meta || {})[w.id]; if (!g) return;
      var ok = 0, n = 0, students = 0;
      rows.filter(function (r) { return r.weekId === w.id; }).forEach(function (r) {
        var bits = (String(r.items || "").match(/(?:^|\s)G:([01]+)/) || [])[1] || ""; if (!bits) return; students++;
        bits.split("").forEach(function (b, i) {
          n++; if (b === "1") ok++;
          var t = g.q[i]; if (!t) return; var k = w.id + "|" + t;
          tags[k] = tags[k] || { desc: (g.tags || {})[t] || t, topic: g.topic, week: w.short, ok: 0, n: 0 }; tags[k].n++; if (b === "1") tags[k].ok++;
        });
      });
      if (n) topics.push({ weekId: w.id, week: w.short, topic: g.topic || w.label, pct: Math.round(ok / n * 100), students: students });
    });
    var T = Object.keys(tags).map(function (k) { var t = tags[k]; return { desc: t.desc, topic: t.topic, week: t.week, pct: Math.round(t.ok / t.n * 100), n: t.n }; })
      .filter(function (t) { return t.n >= 3; }).sort(function (a, b) { return a.pct - b.pct; });
    return { topics: topics.sort(function (a, b) { return a.pct - b.pct; }), rules: T };
  }
  // Hardest questions of one week, with the question text and its correct answer when the lab content is known
  function hardQuestions(rows, meta, limit) {
    return questions(rows).slice(0, limit || 5).map(function (q) {
      var it = meta && meta.items && meta.items[q.sec] && meta.items[q.sec][q.no - 1];
      return Object.assign({ text: it ? it.q : "", answer: it ? it.a : "" }, q);
    });
  }

  // One student's progress (used by the panel profile and the student page)
  function student(rows, weeks, email) {
    var R = rows.filter(function (r) { return r.email === email; }), m = {};
    R.forEach(function (r) { m[r.weekId] = r; });
    var series = weeks.map(function (w) { var r = m[w.id]; return { id: w.id, label: w.short, longLabel: w.label, unit: w.unit, row: r || null, total: r ? r.total : null }; });
    var done = series.filter(function (s) { return s.row; });
    var first = done[0], last = done[done.length - 1], prev = done[done.length - 2];
    return {
      weeksDone: done.length, weeksOpen: weeks.length, series: series,
      avgTotal: round(avg(done.map(function (s) { return s.total; }))),
      last: last ? round1(last.total) : null, lastChange: last && prev ? round1(last.total - prev.total) : null,
      change: first && last && first !== last ? round1(last.total - first.total) : null,
      sections: sectionPct(R), skills: skillPct(R),
      lastSections: last ? sectionPct([last.row]) : null, prevSections: prev ? sectionPct([prev.row]) : null,
      words: missedWords(R, 12), onTime: R.length ? round(R.filter(function (r) { return r.onTime; }).length / R.length * 100) : null
    };
  }

  // Weekly grammar notes for one student. meta[weekId] = { topic, q:[tag per question], tags:{tag: description} }
  function grammarNotes(rows, weeks, email, meta) {
    var m = {}; rows.forEach(function (r) { if (r.email === email) m[r.weekId] = r; });
    return weeks.slice().reverse().map(function (w) {
      var g = (meta || {})[w.id] || { topic: "", q: [], tags: {} }, r = m[w.id];
      if (!r) return { id: w.id, label: w.label, topic: g.topic, done: false };
      var bits = (String(r.items || "").match(/(?:^|\s)G:([01]+)/) || [])[1] || "", wrong = {}, of = {};
      bits.split("").forEach(function (b, i) { var t = g.q[i] || "?"; of[t] = (of[t] || 0) + 1; if (b === "0") wrong[t] = (wrong[t] || 0) + 1; });
      var weak = Object.keys(wrong).map(function (t) { return { tag: t, desc: g.tags[t] || t, wrong: wrong[t], of: of[t] }; }).sort(function (a, b) { return b.wrong - a.wrong; });
      return { id: w.id, label: w.label, topic: g.topic, done: true, correct: bits.split("").filter(function (b) { return b === "1"; }).length, total: bits.length, weak: weak };
    });
  }
  // Institution word pool marked with what this student also missed
  function poolFor(pool, rows, email) {
    var mine = {}; rows.forEach(function (r) { if (r.email === email) (r.wrongWords || []).forEach(function (w) { mine[r.weekId + "|" + w] = 1; }); });
    return (pool || []).map(function (p) { return Object.assign({ mine: !!mine[p.weekId + "|" + p.word] }, p); });
  }

  root.LabStats = { round1: round1, grammarNotes: grammarNotes, poolFor: poolFor, SECTIONS: SECTIONS, SKILLS: SKILLS, avg: avg, summary: summary, grammarTopics: grammarTopics, hardQuestions: hardQuestions, trend: trend, groups: groups, sectionPct: sectionPct, skillPct: skillPct, missedWords: missedWords, questions: questions, student: student };
  if (typeof module !== "undefined") module.exports = root.LabStats;
})(typeof window !== "undefined" ? window : this);
