// 길게 누르기 메뉴의 기능 목록.
// 새 기능을 넣으려면 ACTIONS에 항목 하나를 더하면 된다.
//   id: 고유 이름, label: 메뉴 글씨(함수면 상황에 따라 바뀜), icon: 앞 기호
//   when(ctx): 이 메뉴를 보일지(문제 위에서만, 빈 곳에서만 등). 없으면 항상
//   run(ctx): 눌렀을 때 할 일
// ctx: { problem(누른 자리의 문제, 없으면 null), page(쪽 번호), point([x,y] 쪽 너비 기준 0~1),
//        book, api: { capture, save, openProblem, startBox, refresh, toast, bookmarkPage } }
export const ACTIONS = [
  {
    id: "bookmark-problem", icon: "★",
    label: c => c.problem.bookmark ? "책갈피 빼기" : "책갈피",
    when: c => !!c.problem,
    run: async c => { c.problem.bookmark = !c.problem.bookmark; await c.api.save(c.problem); c.api.toast(c.problem.bookmark ? "책갈피를 꽂았습니다" : "책갈피를 뺐습니다"); }
  },
  {
    id: "to-wrong", icon: "✕",
    label: () => "오답노트로 캡처해서 가져가기",
    when: c => !!c.problem,
    run: async c => {
      const p = c.problem;
      p.thumb = await c.api.capture(p);
      if (p.status !== "wrong" && p.status !== "again") p.status = "wrong";
      await c.api.save(p); c.api.toast("필기까지 찍어서 오답노트에 담았습니다");
    }
  },
  {
    id: "open-record", icon: "✎",
    label: () => "풀이의 길 기록 열기",
    when: c => !!c.problem,
    run: c => c.api.openProblem(c.problem)
  },
  {
    id: "new-to-wrong", icon: "▭",
    label: () => "여기 문제를 감싸서 오답노트로",
    when: c => !c.problem,
    run: c => c.api.startBox({ status: "wrong", toast: "상자로 감싸면 오답노트에 담깁니다" })
  },
  {
    id: "new-problem", icon: "＋",
    label: () => "여기 문제를 감싸서 기록하기",
    when: c => !c.problem,
    run: c => c.api.startBox({ toast: "문제를 상자로 감싸세요" })
  },
  {
    id: "bookmark-page", icon: "🔖",
    label: c => (c.book.bookmarks || []).some(b => b.page === c.page) ? "이 쪽 책갈피 빼기" : "이 쪽에 책갈피",
    when: c => !c.problem,
    run: c => c.api.bookmarkPage(c.page)
  }
];
