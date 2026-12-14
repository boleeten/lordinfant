// 부서별 설정. 같은 코드를 부서마다 따로 배포하고, 환경 변수 VITE_DEPT 로 어느 부서인지 정한다.
// (예: VITE_DEPT=youth → 청소년부. 값이 없거나 모르는 값이면 유아유치부)
// 앱(브라우저)과 서버 함수(api/*.js)가 함께 쓰므로 일반 JS 로 둔다. 타입은 departments.d.ts.
//
// grades.value : DB 에 저장되는 학년 숫자. 0 은 새친구반 전용이라 쓰지 않는다.
// grades.label : 화면에 보이는 이름 (예: "4학년", "중1")
// grades.short : 반 줄임 표기 앞부분 (예: "4" → "4-1반", "중1" → "중1-1반")
// grades.count : 처음 만드는 반 수 (없으면 3)
// grades.birthYear : 데모 데이터의 출생 연도 (없으면 나이로 계산)
// groups       : 운영하는 부 (1부·2부). 한 부만 있으면 [1]
//
// ⚠️ 유아유치부·초등부 외 부서의 학년 구성은 초안이다. 실제 반 구성이 정해지면 고친다.

const range = (from, to, label, short) => Array.from({ length: to - from + 1 }, (_, i) => ({ value: from + i, label: label(i), short: short(i) }));

export const DEPARTMENTS = {
  kinder: {
    church: "주님의교회",
    name: "유아유치부",
    appShort: "유아유치부출첵",
    groups: [1, 2],
    // 4~7세. 반 이름은 "4세 1반"으로 쓴다. 처음에는 부마다 나이별 3개 반이고 관리자 화면에서 더할 수 있다.
    grades: range(4, 7, (i) => `${4 + i}세`, (i) => `${4 + i}세`),
  },
  elementary: {
    church: "주님의교회",
    name: "초등부",
    appShort: "초등부출첵",
    groups: [1, 2],
    grades: range(4, 6, (i) => `${4 + i}학년`, (i) => `${4 + i}`),
  },
  kids: {
    church: "주님의교회",
    name: "유년부",
    appShort: "유년부출첵",
    groups: [1, 2],
    grades: range(1, 3, (i) => `${1 + i}학년`, (i) => `${1 + i}`),
  },
  infant: {
    church: "주님의교회",
    name: "영아부",
    appShort: "영아부출첵",
    groups: [1],
    // 출생 연도로 반을 나눈다 (2026-12-14 결정): 26년생 2개 반, 25년생 4개 반, 새친구반.
    // 저장 값은 어린 쪽부터 1, 2 (진급은 1 → 2, 졸업은 2). 해가 바뀌면 label·short·birthYear 를 새 연도로 고친다.
    grades: [
      { value: 1, label: "26년생", short: "26년생", birthYear: 2026, count: 2 },
      { value: 2, label: "25년생", short: "25년생", birthYear: 2025, count: 4 },
    ],
  },
  youth: {
    church: "주님의교회",
    name: "청소년부",
    appShort: "청소년부출첵",
    groups: [1, 2],
    grades: range(7, 12, (i) => (i < 3 ? `중${i + 1}` : `고${i - 2}`), (i) => (i < 3 ? `중${i + 1}` : `고${i - 2}`)),
  },
};

export function getDept(key) {
  return DEPARTMENTS[key] ?? DEPARTMENTS.infant;
}

/** 학년 이름. 0 이면 새친구반, 설정에 없는 숫자면 "N세" */
export function gradeLabel(dept, grade) {
  if (!grade) return "새친구반";
  return dept.grades.find((g) => g.value === grade)?.label ?? `${grade}세`;
}

/** 반 줄임 표기: "4세 1반", "4-1반", "중1-1반" */
export function classShortLabel(dept, grade, no) {
  if (!grade) return "새친구반";
  const g = dept.grades.find((x) => x.value === grade);
  const short = g ? g.short : String(grade);
  return `${short}${/(세|생)$/.test(short) ? " " : "-"}${no}반`;
}

/** 반 전체 표기: "4학년 1반", "중1 1반" */
export function classLongLabel(dept, grade, no) {
  if (!grade) return "새친구반";
  return `${gradeLabel(dept, grade)} ${no}반`;
}
