/* 출하순번 계산 (기사 화면 run.html · 관리자 화면 pri.html 이 같이 씀)
   규칙
   1) 조 순서: 근무일마다 한 조씩 앞으로 (4-5-6-1-2-3 → 5-6-1-2-3-4 …)
      · 다음 날 첫 조 = 그날 '실제로 첫 상차를 한 조'의 다음 조
      · 집대기 조는 그날 순번에서 빠짐 · 첫 조가 집대기면 다음 조가 앞장서고 두 조 모두 차례를 쓴 것으로 봄
      · 첫 조가 아무도 상차하지 못했으면 (퇴근조 등) 실제로 첫 상차를 한 조가 첫 조
        (교대 후 그 조 자리의 차량이 한 대라도 상차했으면 원래 첫 조 그대로)
      · 실제 상차는 관리팀 출하기록이 있으면 그것으로, 없으면 기사 입력 회전수로 · 관리자가 '실제 첫 조'를 지정하면 그 값
   2) 조 안의 순서: 1조 차례가 지나갈 때마다 한 칸씩 (예: 240 231 232 … → 다음 바퀴 231 232 … 240)
      · 1조가 집대기이거나 건너뛰어진 날도 차례가 지나간 것으로 봄
   3) 휴가·결근·지각 차량은 건너뜀 · 관리자 제외 차량(집행부·관리위원 등)도 건너뜀
   4) 교대: 바꾼 두 차량은 서로 자리를 바꿈 (집대기 교대 = 출근한 차량이 대신 집대기 한 차량 자리로)
   5) 선배차: 제자리에서 빠져 첫 조 마지막 차량 바로 뒤에 선배차 순서대로 들어감 · 첫 조에 있는 선배차는 제자리 그대로
      · 제외 차량이어도 선배차면 들어감
*/
(function (root) {
  var DEF_ANCHOR = { d: "2026-12-08", c: "240" };   // 12/8 첫차 240호 (4조 · 조 안 10번째부터)
  var nx = function (g) { return g % 6 + 1; };
  var addDay = function (d, k) { var x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
  var rot = function (L, k) { if (!L.length) return []; k = ((k % L.length) + L.length) % L.length; return L.slice(k).concat(L.slice(0, k)); };
  // F부터 G까지 (둘 다 포함) 지나가는 조
  var span = function (F, G) { var out = [F], g = F, i = 0; while (g !== G && i++ < 6) { g = nx(g); out.push(g); } return out; };
  // 그날 살아 있는 집대기 조 · 교대
  function dutyOf(DU) {
    DU = DU || {}; var home = DU.homeCancel ? [] : (DU.home || []).map(Number), sw = [];
    (DU.sw || []).forEach(function (x) { if (!x || x.length < 3) return; if (x[2] === "home" && DU.homeCancel) return; if (x[2] === "go" && DU.goCancel) return; sw.push([String(x[0]), String(x[1]), x[2]]); });
    sw.sort(function (a, b) { return (a[2] === "home" ? 0 : 1) - (b[2] === "home" ? 0 : 1); });   // 집대기 교대 먼저, 그다음 퇴근 교대
    return { home: home, sw: sw };
  }
  // 하루 순번
  //  I.groupCars(g, d) → 그 조 차량 (호수 순) · I.skip(c, d) → 휴가·결근·지각 · I.excluded(c, d) → 관리자 제외 · I.duty(d) → 서버 duty · I.pri(d) → 선배차 [호수…] 또는 null
  function dayOrder(I, d, F, off) {
    var du = dutyOf(I.duty(d)), H = du.home, seq = [], g = F, i;
    for (i = 0; i < 6; i++) { seq.push(g); g = nx(g); }
    var live = seq.filter(function (x) { return H.indexOf(x) < 0; }), lead = live.length ? live[0] : F;
    var slots = [], pos = {};
    seq.forEach(function (x) { rot(I.groupCars(x, d), off).forEach(function (c) { pos[c] = slots.length; slots.push({ g: x, c: c, home: H.indexOf(x) >= 0 }); }); });
    du.sw.forEach(function (s) { var a = s[0], b = s[1]; if (pos[a] === undefined || pos[b] === undefined) return; var pa = pos[a], pb = pos[b]; slots[pa].c = b; slots[pb].c = a; pos[a] = pb; pos[b] = pa; slots[pa].sw = slots[pb].sw = 1; });
    var on = slots.filter(function (s) { return !s.home; });
    var here = {}; on.forEach(function (s) { here[s.c] = s; });
    var order = on.filter(function (s) { return !I.skip(s.c, d) && !I.excluded(s.c, d); }).map(function (s) { return { c: s.c, g: s.g, sw: !!s.sw }; });
    var P = I.pri ? I.pri(d) : null, est = P === null || P === undefined; P = (P || []).map(String);
    var moved = [];
    P.forEach(function (c) { var s = here[c]; if (!s || I.skip(c, d)) return; if (s.g === lead && !I.excluded(c, d)) return; moved.push(c); });
    if (moved.length) {
      order = order.filter(function (o) { return moved.indexOf(o.c) < 0; });
      var k = 0; while (k < order.length && order[k].g === lead) k++;
      var ins = moved.map(function (c) { return { c: c, g: here[c].g, pri: 1 }; });
      order = order.slice(0, k).concat(ins, order.slice(k));
    }
    // 조출: 그날 조출 명단(확정)이 있으면 그 차량들을 맨 앞에 조출 순서대로 · 원래 자리에서는 빠짐
    var J = (I.jo ? I.jo(d) : null) || [], jo = [];
    J.forEach(function (c) { c = String(c); if (jo.indexOf(c) < 0 && !I.skip(c, d)) jo.push(c); });
    if (jo.length) { order = jo.map(function (c) { return { c: c, g: here[c] ? here[c].g : I.groupOf(c), jo: 1 }; }).concat(order.filter(function (o) { return jo.indexOf(o.c) < 0; })); }
    order.forEach(function (o, n) { o.n = n + 1; if (P.indexOf(o.c) >= 0) o.pr = 1; });   // pr: 선배차 (첫 조에 그대로 있는 선배차 포함) · pri: 첫 조 뒤로 옮긴 선배차
    return { d: d, F: F, off: off, lead: lead, live: live, home: H, order: order, priEst: est, slots: on, jo: jo };
  }
  // 실제 첫 상차 조: 순번에 남은 조를 앞에서부터 보며 그 조 자리의 차량(선배차로 옮긴 차량 제외) 중 한 대라도 상차했으면 그 조
  //  · 아직 모르는 차량(입력 전)이 있으면 그 조로 봄 · 모두 0회면 다음 조로
  function actOf(I, R) {
    var f = I.first && I.first[R.d]; if (f) return +f;
    for (var i = 0; i < R.live.length; i++) { var g = R.live[i], L = R.slots.filter(function (s) { return s.g === g; }), unk = false, any = false, n = 0;
      L.forEach(function (s) { if (I.excluded(s.c, R.d) || I.skip(s.c, R.d) || (R.jo || []).indexOf(s.c) >= 0) return;   /* 조출 차량은 첫 조 판단에 넣지 않음 (8시 전 따로 나감) */ n++; var v = I.loaded(s.c, R.d); if (v === null || v === undefined) unk = true; else if (v > 0) any = true; });
      if (any || unk) return g; }
    return R.lead;
  }
  // 기준일부터 until 까지 근무일마다 계산 → { 날짜: 하루 결과 }
  function run(I, until) {
    var A = I.anchor || DEF_ANCHOR, a0 = String(A.c || DEF_ANCHOR.c), d = A.d || DEF_ANCHOR.d, F = I.groupOf(a0), L0 = I.groupCars(F, d), off = Math.max(0, L0.indexOf(a0));
    if (A.g && A.off !== undefined) { F = +A.g; off = +A.off; }
    var out = {}, guard = 0;
    while (d <= until && guard++ < 800) {
      if (I.isWork(d)) {
        if (d !== (A.d || DEF_ANCHOR.d)) { var du = dutyOf(I.duty(d)), g = F, j = 0; while (du.home.indexOf(g) >= 0 && j++ < 6) g = nx(g);
          if (span(F, g).indexOf(1) >= 0) off++; }   // 1조 차례가 지나가면 조 안 순서 한 칸
        var R = dayOrder(I, d, F, off), act = actOf(I, R); R.act = act; out[d] = R;
        if (act !== R.lead && span(nx(R.lead), act).indexOf(1) >= 0) off++;   // 0회로 넘어간 조 사이에 1조가 있었으면
        F = nx(act);
      }
      d = addDay(d, 1);
    }
    return out;
  }
  // 조출 명단 (관리자 '조출'과 같은 계산): jo = 서버 jo { ev:[{d,n,ex,fx}], off:{날짜:{호수:사유}} } · cars = 호수 순 → { 날짜: [조출 차량…] }
  function joPicks(jo, cars) { jo = jo || {}; var off = jo.off || {}, ev = (jo.ev || []).slice().sort(function (a, b) { return String(a.d).localeCompare(String(b.d)); }), st = { ptr: 0, owe: [] }, out = {}, N = cars.length;
    if (!N) return out;
    ev.forEach(function (e) { var n = +e.n || 0, O = off[e.d] || {}, ex = e.ex || [], fx = e.fx || [], picked = [], owe = [], has = function (L, c) { return L.some(function (x) { return x.c === c; }); };
      var why = function (c) { return O[c] || (ex.indexOf(c) >= 0 ? "관리자 제외" : ""); };
      st.owe.forEach(function (o) { if (fx.indexOf(o.c) >= 0) owe.push(o); else if (picked.length < n && !why(o.c)) picked.push({ c: o.c }); else owe.push(why(o.c) ? { c: o.c, why: why(o.c) } : o); });
      var p = st.ptr, g = 0;
      while (picked.length < n && g++ < N) { var c = cars[p % N]; p++; if (fx.indexOf(c) >= 0 || has(picked, c) || has(owe, c)) continue; if (why(c)) owe.push({ c: c, why: why(c) }); else picked.push({ c: c }); }
      st = { ptr: p % N, owe: owe }; out[e.d] = picked.map(function (x) { return x.c; }); });
    return out; }
  root.HC_ORD = { run: run, dayOrder: dayOrder, joPicks: joPicks, DEF_ANCHOR: DEF_ANCHOR, addDay: addDay };
})(typeof window !== "undefined" ? window : this);
