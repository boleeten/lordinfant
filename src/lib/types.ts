/** staff = 일반 관리자(권한 범위: 학생 데이터 조회): 모든 반의 출석체크와 학생 정보 보기만 한다 */
export type Role = "teacher" | "head" | "staff" | "admin" | "super" | "owner";
/** 관리자 권한 없이 조회(staff) 권한만 있는 사람 (관리자 화면에서 일부 메뉴만, 수정 버튼 없이 본다) */
export const isStaffOnly = (u: { roles: Role[] }) => u.roles.includes("staff") && !u.roles.includes("admin") && !u.roles.includes("super");
export type Mark = "P" | "A"; // 출석 / 결석 (값이 없으면 미확인)
export type Gender = "남" | "여";
export type StudentStatus = "등록" | "새친구" | "장결자" | "교회이동" | "졸업";
/** 재적(등록) 학생: 전체 인원·부별 인원·출석률 집계 대상. 새친구는 재적에 넣지 않는다 */
export const isEnrolled = (s: StudentStatus) => s === "등록";
/** 반 출석부에 오르는 학생: 등록 + 새친구 (새친구반 출석체크·3주 연속 출석 판단) */
export const attendsClass = (s: StudentStatus) => s === "등록" || s === "새친구";
export type AssignKind = "담임" | "보조";

export interface User {
  id: string;
  loginId: string;
  name: string;
  password: string; // 데모 모드 전용. Supabase 모드에서는 사용하지 않는다.
  roles: Role[];
  group: 1 | 2 | null;
  title?: string; // 목사님, 행정팀장 등
  active: boolean;
  mustChangePassword: boolean;
  pushAllowed: boolean;
  adminScope?: string;
  birthDate?: string | null; // 교사 생년월일 YYYY-MM-DD (birthLunar면 음력 날짜)
  birthLunar?: boolean;
  /** 배정된 팀 (행정팀·기획팀 등, 여러 개 가능). 반 담당과 별개다 */
  teams?: string[];
  /** 본인이 등록한 얼굴 사진 (480×480으로 줄인 data URL) */
  photo?: string;
}

export interface ClassRoom {
  id: string;
  group: 1 | 2;
  grade: number;
  no: number;
  capacity: number;
  /** 관리자가 바꾼 반 이름 (예: "사랑반"). 없으면 나이·번호로 만든 기본 이름을 쓴다 */
  name?: string | null;
}

export interface Assignment {
  userId: string;
  classId: string;
  kind: AssignKind;
}

export interface Student {
  id: string;
  name: string;
  /** 성별. 예전에 등록한 학생은 비어 있을 수 있다 */
  gender?: Gender | null;
  /** 생년월일 YYYY-MM-DD. 비어 있을 수 있다 */
  birthDate?: string | null;
  classId: string;
  status: StudentStatus;
  /** 엄마·아빠 연락처. 둘 중 하나는 있어야 한다(일괄 등록으로 이름만 넣은 학생은 비어 있을 수 있다) */
  motherPhone: string;
  fatherPhone: string;
  /** 알레르기 (예: "우유, 땅콩"). 없으면 빈 값 */
  allergy: string;
  /** 새친구반의 단순 방문: 3주 연속 출석해도 반 배정 대상에 넣지 않는다 */
  visitor: boolean;
  photo?: string;
}

export interface SessionState {
  completed: boolean;
  savedAt: string; // ISO
  savedBy: string;
}

export interface Note {
  id: string;
  studentId: string;
  date: string; // 주일
  reason: string | null;
  content: string;
  authorId: string;
  createdAt: string;
  /** 최고 관리자의 심방 답변 */
  reply?: string | null;
  replyBy?: string | null;
  replyAt?: string | null;
}

/** 심방노트 아래 대화 한 줄 (목사님 답변 · 교사 답글) */
export interface NoteComment {
  id: string;
  noteId: string;
  authorId: string;
  body: string;
  createdAt: string;
  updatedAt?: string | null;
}

export interface AppNotification {
  id: string;
  userId: string;
  kind: "student" | "teacher" | "reply" | "message";
  title: string;
  body: string;
  date: string; // 대상 주일
  createdAt: string;
  read: boolean;
  /** 누르면 이동할 화면. 없으면 해당 주일 출석체크 화면 */
  link?: string | null;
}

export interface NotifLog {
  id: string;
  at: string;
  mode: "자동" | "수동";
  userId: string;
  target: string;
  result: "성공" | "실패" | "권한 미허용";
}

export interface AuditLog {
  id: string;
  at: string;
  actorId: string;
  type: string;
  target: string;
  before: string;
  after: string;
}

export interface MessageLink {
  url: string;
  label?: string;
}

/** 관리자가 교사에게 보내는 메세지. 여러 명에게 보내도 1건이다 */
export interface TeacherMessage {
  id: string;
  title: string;
  body: string;
  /** Supabase 모드: 저장소 경로(`${id}/1.jpg`), 데모 모드: data URL */
  images: string[];
  links: MessageLink[];
  senderId: string | null;
  createdAt: string;
  /** 관리자가 '삭제'한 시각. 관리자 목록에서만 숨기고 교사는 계속 본다 */
  hiddenAt?: string | null;
}

/** 받는 사람별 읽음 기록 */
export interface MessageReceipt {
  messageId: string;
  userId: string;
  readAt: string | null;
  /** 교사가 자기 메세지함에서 지운 시각 */
  deletedAt?: string | null;
}

export interface Settings {
  year: number;
  studentNotifyTime: string;
  studentNotifyOn: boolean;
  teacherNotifyTime: string;
  teacherNotifyOn: boolean;
  sheetLastSuccess: string | null;
  sheetLastFail: string | null;
  sheetSyncCount: number;
  sheetFailCount: number;
  /** 동기화할 구글 시트 파일 ID (교사 공유용 출석대장 / 관리자 전용) */
  sheetSharedId?: string | null;
  sheetPrivateId?: string | null;
  /** 계정 삭제 권한을 받은 사용자 ID (계정 총괄은 항상 가능) */
  accountDeleters?: string[];
  /** 교사에게 배정할 수 있는 팀 이름. 없으면 기본 네 팀 */
  teams?: string[];
  lastBackup: string | null;
}

/** 달란트 (영아부 전용). 출석 코인은 출석 기록으로 계산하고 여기 저장하지 않는다. */
export type TalentKind = "verse" | "prayer" | "family" | "spend" | "bonus";
export interface Talent {
  id: string;
  studentId: string;
  date: string; // 주일 (사용은 사용한 날)
  kind: TalentKind;
  /** 코인 수. 사용(spend)은 음수 */
  amount: number;
  /** 그 주에 한 횟수(1~7). 2026년부터 축복기도문에만 쓴다. 점수는 한 달 합계로 계산하므로 amount 는 0 */
  times?: number | null;
  memo?: string | null;
  authorId: string;
  createdAt: string;
}

/** 영아부 일정 (관리자가 등록, 교사는 보기만) */
export interface CalendarEvent {
  id: string;
  title: string;
  /** 태그 id (lib/calendar.ts 의 EVENT_TAGS) */
  category: string;
  place: string | null;
  memo: string | null;
  startDate: string;
  endDate: string;
  /** "HH:MM". 비어 있으면 하루 종일 */
  startTime: string | null;
  endTime: string | null;
  /** 반복으로 함께 만든 일정끼리 같은 값. 앞부분이 반복 종류다 (lib/calendar.ts 의 seriesText) */
  seriesId?: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Data {
  version: number;
  users: User[];
  classes: ClassRoom[];
  assignments: Assignment[];
  students: Student[];
  /** key: `${date}|${studentId}` */
  studentMarks: Record<string, Mark>;
  /** key: `${date}|${userId}` */
  teacherMarks: Record<string, Mark>;
  /** key: `${date}|class:${classId}` 또는 `${date}|group:${1|2}` */
  sessions: Record<string, SessionState>;
  notes: Note[];
  notifications: AppNotification[];
  notifLogs: NotifLog[];
  audits: AuditLog[];
  /** 교사별 메세지 (최신순) */
  messages?: TeacherMessage[];
  /** 심방노트 대화 */
  comments?: NoteComment[];
  receipts?: MessageReceipt[];
  /** 달란트 체크·사용 기록 */
  talents?: Talent[];
  /** 캘린더 일정 */
  events?: CalendarEvent[];
  settings: Settings;
}

export const REASONS = ["질병", "가족 행사·여행", "늦잠", "연락 안 됨", "기타"] as const;

/** 앱 관리자(개발·유지보수용) 계정. 권한은 최고관리자지만 본인 외 다른 사람의 관리자 목록에는 보이지 않는다. */
export const HIDDEN_ACCOUNT_IDS = ["bogu386678"];
export const visibleTo = (me: { id: string } | null | undefined) => (u: { id: string; loginId: string }) =>
  !HIDDEN_ACCOUNT_IDS.includes(u.loginId) || u.id === me?.id;
