/* ESL Plus Yönetim Paneli — leave rules (shared by the Apps Script backend and the demo mode).
   All dates are "YYYY-MM-DD" strings. No Sheet access here: pure functions only. */

var LeaveCore = (function () {

  function parse(s) { var p = String(s).slice(0, 10).split("-"); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function fmt(t) { var d = new Date(t); return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  var DAY = 86400000;

  // Same month/day n years later (29 Feb -> 28 Feb in non-leap years)
  function addYears(s, n) {
    var p = String(s).split("-"), y = +p[0] + n, m = +p[1], d = +p[2];
    var last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return y + "-" + pad(m) + "-" + pad(Math.min(d, last));
  }

  // Completed years of service on a given date
  function yearsOfService(start, on) {
    if (!start || on < start) return 0;
    var n = +on.slice(0, 4) - +start.slice(0, 4);
    if (addYears(start, n) > on) n--;
    return Math.max(0, n);
  }

  // Legal minimum (İş Kanunu md. 53) for SGK'lı staff, by completed years
  function legalMinimum(years, over50) {
    if (years < 1) return 0;
    var d = years <= 5 ? 14 : (years < 15 ? 20 : 26);
    return over50 ? Math.max(d, 20) : d;
  }

  // rules: [{type:"SGK'lı tam zamanlı", minYears:1, maxYears:5, days:14}, ...]  (maxYears empty = no upper limit)
  function entitlementFor(teacher, years, rules) {
    if (years < 1) return 0;
    if (teacher.override !== "" && teacher.override !== null && teacher.override !== undefined && !isNaN(+teacher.override)) return +teacher.override;
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (String(r.type).trim() !== String(teacher.employment).trim()) continue;
      var lo = r.minYears === "" ? 0 : +r.minYears, hi = (r.maxYears === "" || r.maxYears === null || r.maxYears === undefined) ? Infinity : +r.maxYears;
      if (years >= lo && years <= hi) return +r.days;
    }
    return 0;
  }

  // Suggested day count: calendar days minus Sundays and official holidays
  function suggestDays(start, end, holidays) {
    if (!start || !end || end < start) return 0;
    var set = {}; (holidays || []).forEach(function (h) { set[h] = 1; });
    var n = 0;
    for (var t = parse(start); t <= parse(end); t += DAY) {
      if (new Date(t).getUTCDay() === 0) continue;
      if (set[fmt(t)]) continue;
      n++;
    }
    return n;
  }
  function calendarDays(start, end) { return end < start ? 0 : Math.round((parse(end) - parse(start)) / DAY) + 1; }

  /* Balance of annual leave.
     launch: date the system started; teacher.openingBalance = days available on that date (carry-over included).
     Every contract anniversary after launch adds that year's entitlement. Approved leave of a type that is deducted,
     starting on/after launch, is subtracted. Unused days carry over without limit. */
  function balance(teacher, leaves, types, rules, launch, today) {
    var deduct = {}; types.forEach(function (t) { deduct[t.name] = t.deducted; });
    var start = teacher.start, years = yearsOfService(start, today);
    var earned = 0, anniversaries = [];
    if (start) {
      for (var n = 1; n <= years; n++) {
        var a = addYears(start, n);
        if (a > launch && a <= today) { var e = entitlementFor(teacher, n, rules); earned += e; anniversaries.push({ date: a, years: n, days: e }); }
      }
    }
    var lastAnniv = years >= 1 ? addYears(start, years) : start;
    var nextAnniv = start ? addYears(start, years + 1) : "";
    var used = 0, pending = 0, usedThisYear = 0;
    var mine = leaves.filter(function (l) { return l.email === teacher.email; });
    mine.forEach(function (l) {
      if (!deduct[l.type]) return;
      var d = +l.days || 0;
      if (l.status === "Onaylandı" && l.start >= launch) used += d;
      if (l.status === "Beklemede") pending += d;
      if (l.status === "Onaylandı" && l.start >= lastAnniv && l.start < nextAnniv) usedThisYear += d;
    });
    var thisYear = entitlementFor(teacher, years, rules);
    var remaining = (+teacher.openingBalance || 0) + earned - used;
    var legal = teacher.sgk ? legalMinimum(years, teacher.over50) : 0;
    return {
      years: years,
      thisYearEntitlement: thisYear,
      usedThisYear: usedThisYear,
      remaining: remaining,
      opening: +teacher.openingBalance || 0,
      earned: earned,
      usedSinceLaunch: used,
      pending: pending,
      availableAfterPending: remaining - pending,
      leaveYearStart: lastAnniv,
      nextRenewal: nextAnniv,
      nextEntitlement: start ? entitlementFor(teacher, years + 1, rules) : 0,
      legalMinimum: legal,
      belowLegal: !!(teacher.sgk && years >= 1 && thisYear < legal),
      anniversaries: anniversaries
    };
  }

  // Days already taken of one type in the current leave year (for yearly caps)
  function usedOfTypeThisYear(teacher, leaves, typeName, leaveYearStart, nextRenewal) {
    var s = 0;
    leaves.forEach(function (l) {
      if (l.email !== teacher.email || l.type !== typeName) return;
      if ((l.status === "Onaylandı" || l.status === "Beklemede") && l.start >= leaveYearStart && l.start < nextRenewal) s += +l.days || 0;
    });
    return s;
  }

  // Other people's approved/pending leave that overlaps a date range
  function overlaps(leaves, email, start, end) {
    return leaves.filter(function (l) {
      return l.email !== email && (l.status === "Onaylandı" || l.status === "Beklemede") && l.start <= end && l.end >= start;
    });
  }

  function addDays(s, n) { return fmt(parse(s) + n * DAY); }

  return {
    parse: parse, fmt: fmt, addYears: addYears, addDays: addDays, yearsOfService: yearsOfService, legalMinimum: legalMinimum,
    entitlementFor: entitlementFor, suggestDays: suggestDays, calendarDays: calendarDays, balance: balance,
    usedOfTypeThisYear: usedOfTypeThisYear, overlaps: overlaps
  };
})();

if (typeof module !== "undefined") module.exports = LeaveCore;
