/** 소셜 로그인에서 받아오는 정보로 회원가입 폼을 채운다. */

"use client";

import {

  useToast

} from "@/context/ToastContext";

import { SIGNUP_STEP_NAMES, trackEvent } from "@/shared/lib/analytics";
import { createExternalUser, saveExternalIntroNote } from "@/shared/lib/api/externalApi";
import { clearTokens, hasValidSession } from "@/shared/lib/auth";
import { API_ERROR_CODE, describeError, hasApiErrorCode } from "@/shared/lib/api/apiError";
import { useBackClose } from "@/shared/hooks/useBackClose";
import { useHistoryBackGuard } from "@/shared/hooks/useHistoryBackGuard";
import { closeTopOverlay } from "@/shared/lib/overlayStack";
import { calculateAge, toAgeBucket } from "@/shared/lib/age";
import { avatarImageUrl } from "@/shared/lib/avatar";
import type { CreateExternalUserBody } from "@/shared/lib/api/externalApi";
import { INTRO_NOTE_FIELDS } from "@/features/profile/model/introNotes";

import type {

  ControlButtonVariant,

  FormData,

  OnChange

} from "@/types/type";
import type { KakaoLoginResult } from "@/types/kakao";

import {

  useRouter

} from "next/navigation";

import {

  useEffect,

  useRef,

  useState

} from "react";

import {

  Body2Normal,

  Label1Normal

} from "@/shared/ui";

import { OnboardingLayout } from "@/components/onboarding/OnboardingLayout";



import {

  Step0

} from "@/components/onboarding/step/Step0";



import type {

  Step2Ref

} from "./step/Step_2";
import {

  NICKNAME_TAKEN_MESSAGE,
  Step2Profile

} from "./step/Step_2";

import type {

  Step3Ref

} from "./step/Step_3";
import {

  Step3Intro

} from "./step/Step_3";

interface TutorialProps {
  initialData?: KakaoLoginResult;
}

/**
 * 생년월일 문자열을 BE의 LocalDateTime 형식(`yyyy-MM-dd HH:mm:ss`)으로 변환한다.
 * 날짜 입력값의 날짜 부분을 그대로 보존한다.
 */
function toLocalDateTime(birthDate: string): string {
  return `${birthDate.slice(0, 10)} 00:00:00`;
}

/**
 * 외부 성별 표현("MALE"/"male"/"FEMALE"/"female")을 폼 내부 값("man"/"woman")으로 변환한다.
 * 매칭되지 않으면 fallback을 그대로 반환한다.
 */
function toFormGender(gender: string | undefined, fallback: FormData["gender"]): FormData["gender"] {
  const normalized = gender?.toLowerCase();
  if (normalized === "male") return "man";
  if (normalized === "female") return "woman";
  return fallback;
}


/** 소개노트 마지막 문항(Q10, "나를 한 줄로 표현한다면?"). 회원가입 introduction으로 전송된다. */
const LAST_INTRO_NOTE_INDEX = INTRO_NOTE_FIELDS.length - 1;

export function Tutorial({ initialData }: TutorialProps) {
  const { showToast, removeToast } = useToast();
  const router = useRouter();

  // --- State ---
  // ✅ initialData가 존재하면 이미 로그인이 된 상태이므로 Step 1부터 시작
  const [step, setStep] = useState(initialData ? 1 : 0); 
  const [controlButton, setControlButton] = useState<ControlButtonVariant>("disabled");
  // 소개 노트 답변 편집 중에는 하단 CTA를 감춘다 — 키보드 위에 겹쳐 입력 영역이 너무 좁아진다.
  const [editingIntroAnswer, setEditingIntroAnswer] = useState(false);

  // --- Refs ---
  // 본인인증 스텝을 없애 온보딩은 2단계다(2026-08-30). 컴포넌트 파일명(Step_2/Step_3)은
  // 그대로라 ref 이름도 컴포넌트를 따르고, 화면 번호와는 하나씩 어긋난다.
  const step2Ref = useRef<Step2Ref>(null);      // 1단계: 프로필
  const step3Ref = useRef<Step3Ref>(null);      // 2단계: 소개 노트
  // 방금 처리한 뒤로가기가 가입을 떠났는지(goPrevStep 이 세운다). 히스토리 가드가 다시 쌓을지를 가른다.
  const leftSignupRef = useRef(false);

  // --- Form Data ---
  const [formData, setFormData] = useState<FormData>({
    email: initialData?.email || "",
    pic: initialData?.profileImage || "m1",
    nickname: initialData?.nickname || "",
    gender: toFormGender(initialData?.gender, null),
    interest: [],
    birthDate: initialData?.birthDate || "",
    place: null,
    job: null,
    introduce: Array.from({ length: 10 }, () => ""),
    kakaoId: initialData?.kakaoId || undefined,
  });

  // 가입 버튼에서 3003(닉네임을 남이 가져감)을 받아 1단계로 되돌렸을 때 인풋 아래에 띄울 오류.
  const [nicknameConflictErrors, setNicknameConflictErrors] = useState<string[] | undefined>(undefined);

  // 소셜 로그인이 준 이메일. 있으면 가입 화면에서 수정할 수 없게 잠근다.
  const [providerEmail, setProviderEmail] = useState(initialData?.email || "");

  const handleInputChange: OnChange = (key, value) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  // ✅ initialData가 변경될 때 formData를 업데이트
  useEffect(() => {
    if (initialData) {
      if (initialData.email) setProviderEmail(initialData.email);
      setFormData((prev) => ({
        ...prev,
        email: initialData.email || prev.email,
        birthDate: initialData.birthDate || prev.birthDate,
        pic: initialData.profileImage || prev.pic,
        nickname: initialData.nickname || prev.nickname,
        gender: toFormGender(initialData.gender, prev.gender),
        kakaoId: initialData.kakaoId || prev.kakaoId,
      }));
    }
  }, [initialData]);

  // ✅ 기존 회원 체크 로직 (Tutorial 마운트 시 실행)
  useEffect(() => {
    if (initialData?.isRegistered) {
      router.push("/home");
    }
  }, [initialData, router]);

  /**
   * 가입 퍼널의 분모.
   *
   * 이 단계들은 **전부 URL "/" 하나 안에서** step 상태로 돌아가기 때문에, 화면 추적
   * 만으로는 어디서 이탈했는지 원리적으로 알 수 없다. 이 이벤트가 유일한 관측 수단이다.
   *
   * 기존 회원(`isRegistered`)은 세지 않는다 — 바로 위 effect 가 /home 으로 밀어내는
   * 동안 잠깐 마운트될 뿐이라, 세면 가입을 시작하지도 않은 사람이 분모에 들어간다.
   */
  const reportedStep = useRef<number | null>(null);
  useEffect(() => {
    if (initialData?.isRegistered) return;
    // 로그인한 회원이 앱을 켤 때도 "/" 가 스플래시 아래 잠깐 마운트됐다가 /home 으로 넘어간다.
    if (step === 0 && hasValidSession()) return;
    /*
     * 같은 단계를 두 번 세지 않는다. 마운트가 한 번 더 일어나도(개발 모드의 StrictMode
     * 이중 호출, 부모 리렌더로 인한 재마운트) 퍼널의 분모가 부풀지 않아야 한다.
     * 2단계에서 뒤로 와 1단계에 다시 들어오는 것은 진짜 재진입이라 그대로 센다.
     */
    if (reportedStep.current === step) return;
    reportedStep.current = step;
    trackEvent("signup_step_view", { step_index: step, step_name: SIGNUP_STEP_NAMES[step] });
  }, [step, initialData?.isRegistered]);

  // --- Step 0에서 로그인 완료 시 호출되는 핸들러 ---
  const handleLoginComplete = (loginResult: KakaoLoginResult) => {
    if (loginResult.isRegistered) {
      router.push("/home");
    } else {
      if (loginResult.email) setProviderEmail(loginResult.email);
      setFormData((prev) => ({
        ...prev,
        kakaoId: loginResult.kakaoId,
        nickname: loginResult.nickname || prev.nickname,
        pic: loginResult.profileImage || prev.pic,
        email: loginResult.email || prev.email,
        birthDate: loginResult.birthDate || prev.birthDate,
        gender: toFormGender(loginResult.gender, prev.gender),
      }));
      setStep(1);
    }
  };

  // --- 페이지 이동 로직 ---
  /**
   * @param introduce 가입에 실을 소개 노트 답. "다 작성했어요"는 입력창에 떠 있는 값(질문별
   *   저장을 아직 누르지 않은 답 포함)을 넘긴다 — 검증을 그 값으로 통과시켰으니 보내는 것도
   *   같아야 한다. 저장된 값(`formData`)만 보내면 Q10 을 쓰고 질문 저장을 누르지 않은 채
   *   완료했을 때 검증은 통과하고 Q10 은 빈 채로 가입됐다. "다음에 할래요"는 넘기지 않는다.
   */
  const goNextStep = async (introduce: string[] = formData.introduce) => {
    // 1단계(프로필) → 2단계(소개 노트): 단순 페이지 이동
    if (step < 2) {
      trackEvent("signup_step_complete", {
        step_index: step,
        step_name: SIGNUP_STEP_NAMES[step],
      });
      setControlButton("disabled");
      setStep((prev) => prev + 1);
    } 
    // 2단계: 최종 회원가입 요청
    else {
      try {
        /*
         * 1. 나이 처리: 생년월일에서 만 나이를 구해 BE 가 받는 연령대 값으로 내린다.
         *
         *    ⚠️ 하한값(20·25·30…)과 중앙값(22·27·32…) 중 무엇을 보낼지는 아직
         *    확정되지 않았다. BE 위키 Frontend-Kakao-General-App-Guide §2 는 중앙값이라고
         *    하고 현재 코드는 하한값을 보낸다 — INTEGRATION-TODO.md §B-6.
         *    (표시용 `formatAgeRange` 는 구간으로 분류하므로 둘 중 어느 쪽이 와도 옳게 나온다.)
         */
        const age = calculateAge(formData.birthDate ?? "");

        // 2. 성별 처리: 백엔드 스펙(MALE/FEMALE)에 맞춰 대문자 변환
        let parsedGender = formData.gender || "";
        if (parsedGender === "man") parsedGender = "MALE";
        if (parsedGender === "woman") parsedGender = "FEMALE";

        /*
         * 3. 가입 필수값 가드.
         *
         * 카카오 일반 앱 전환(BE 위키 Frontend-Kakao-General-App-Guide §2)으로 `gender`·`age`
         * 가 **필수**가 됐다. 없으면 `0001`(400) 이다. 정상 흐름에서는 Step2 검증이 둘 다
         * 보장하지만, 그 검증은 `step2Ref.current` 가 있을 때만 도는 조건부 가드라
         * 참조가 비면 통째로 건너뛴다.
         *
         * 예전에는 그 경우 `age: 0` · `gender: ""` 로 요청이 나갔다. 이제는 서버가 거절하고,
         * 사용자에게는 "회원가입 중 문제가 발생했어요"라는 원인 없는 문구만 보인다.
         * 요청을 보내지 않고 어디를 고쳐야 하는지 말해 주는 편이 낫다.
         */
        if (!parsedGender || age === null) {
          trackEvent("signup_fail", {
            step_index: step,
            step_name: SIGNUP_STEP_NAMES[step],
            // 어떤 값이 비었는지만 남긴다. 입력값 자체는 절대 싣지 않는다.
            reason: "missing_gender_or_age",
          });
          showToast("성별과 생년월일을 입력해주세요.", "error");
          return;
        }

        const parsedAge = toAgeBucket(age);

        // 3. 회원가입 payload 생성 (인증은 Authorization 헤더로 처리되므로 provider 정보는 보내지 않는다)
        const createUserDto: CreateExternalUserBody = {
          nickname: formData.nickname,

          // 전화번호는 수집하지 않는다(2026-08-30). 본인인증을 빼면서 유일한 수집
          // 경로가 사라졌고, 소셜 로그인도 번호를 주지 않는다. 라이브 스펙상 nullable.
          phoneNumber: null,

          // 이름도 수집하지 않는다(2026-09-06). 라이브 스펙상 nullable 이라 아예
          // 싣지 않는다 — 개인정보처리방침의 필수 수집 항목에 없다.

          // 이메일은 Step2 의 필수 입력이다. 그래도 공백만 들어온 경우를 대비해
          // 라이브 스펙상 nullable 인 점을 살려 빈 값은 null 로 보낸다.
          email: formData.email.trim() || null,

          gender: parsedGender,
          age: parsedAge,

          // 생년월일은 LocalDateTime 형식으로 변환, 값이 없으면 null로 전송
          birthDate: formData.birthDate ? toLocalDateTime(formData.birthDate) : null,

          // 프로필 정보(Step2 코드 값). Step2 검증에서 필수 입력이 보장된다.
          interests: formData.interest,
          location: formData.place ?? "",
          job: formData.job ?? "",

          // 사용자가 선택한 아바타(formData.pic: "m1"/"f4" 등)를 Step_2 가 보여 준 그림 주소 그대로 보낸다.
          // 별도 profileImageUrl 필드는 없다 — 이 경로가 프로필 조회의 profileImageUrl로 나간다.
          // 예전에는 옛 그림 세트(/onboarding/profileimg/avatar/*.svg)를 보내 고른 것과 다른 그림이 떴다(avatar.ts).
          caricature: avatarImageUrl(formData.pic),

          // 한 줄 소개. 소개노트 마지막 문항(Q10)의 답변이 그대로 여기로 간다.
          introduction: introduce[LAST_INTRO_NOTE_INDEX]?.trim() || null,
        };

        await createExternalUser(createUserDto);

        // 여기가 전환 지점이다. 소개 노트 저장은 실패해도 가입은 이미 끝났으므로
        // 그 앞에서 쏜다 — 뒤에 두면 노트 저장이 실패한 가입이 전환에서 빠진다.
        trackEvent("signup_step_complete", {
          step_index: step,
          step_name: SIGNUP_STEP_NAMES[step],
        });
        trackEvent("signup_complete", {});

        // 소개노트는 가입 후 문항별로 저장한다. Q10 도 포함한다 — introduction 으로도
        // 보내지만 소개노트 조회(/intro-notes)는 문항별 저장분만 돌려주므로, 여기서 빠지면
        // 상대 프로필의 필수 노출 문항(Q10)이 비어 보인다.
        // 소개노트 저장이 실패해도 가입 자체는 끝난 상태라 되돌리지 않고 넘어간다.
        await Promise.allSettled(
          INTRO_NOTE_FIELDS
            .map((field, index) => ({ code: field.code, answer: introduce[index]?.trim() ?? "" }))
            .filter(({ answer }) => answer.length > 0)
            .map(({ code, answer }) => saveExternalIntroNote(code, answer)),
        );

        router.push("/onboarding/complete");
      } catch (error: unknown) {
        console.error("Signup failed:", describeError(error));
        /*
         * 3003: 확인할 때 잡아 둔 10분 예약이 만료된 사이 남이 그 닉네임을 가져갔다.
         * 닉네임 단계로 돌려보내 다시 고르게 한다. 작성한 소개 노트(formData)는 그대로 남는다.
         */
        if (hasApiErrorCode(error, API_ERROR_CODE.NICKNAME_ALREADY_EXISTS)) {
          trackEvent("signup_fail", {
            step_index: step,
            step_name: SIGNUP_STEP_NAMES[step],
            reason: "nickname_taken",
          });
          setNicknameConflictErrors([NICKNAME_TAKEN_MESSAGE]);
          setControlButton("disabled");
          setStep(1);
          showToast("다른 분이 먼저 이 닉네임을 사용했어요. 닉네임을 다시 정해 주세요.", "error");
          return;
        }
        trackEvent("signup_fail", {
          step_index: step,
          step_name: SIGNUP_STEP_NAMES[step],
          reason: "create_user_failed",
        });
        // 에러 메시지를 사용자에게 보여줄 때, 너무 기술적인 내용보다는 부드럽게 표현
        showToast("회원가입 중 문제가 발생했어요. 잠시 후 다시 시도해주세요.", "error");
      }
    }
  };
  /**
   * 뒤로가기.
   *
   * 2단계(소개 노트)에서는 1단계로 돌아간다. **1단계(프로필)에서는 가입 포기**라
   * 첫 화면(로그인)으로 내보낸다 — 여기가 가입의 첫 화면이라 되돌아갈 단계가 없는데도
   * 이전에는 아무 일도 하지 않아, 뒤로 버튼이 고장 난 것처럼 보였다.
   *
   * 나갈 때 토큰을 지우는 것이 핵심이다. 소셜 로그인은 가입 전에 이미 accessToken 을
   * 발급하는데, 그 토큰을 든 채 "/" 로 가면 ClientLayout 의 계정 상태 확인이 3001
   * (SIGNUP_INCOMPLETE)로 떨어지고 SignupIncompleteGate 가 곧바로
   * `/auth/callback?signupRequired=true` 로 되돌려 보낸다(=뒤로가기가 먹지 않는다).
   * 계정이 아직 없으니 지울 것도 localStorage 의 accessToken 뿐이다.
   */
  const goPrevStep = () => {
    if (step > 1) {
      setStep((prev) => prev - 1);
      return;
    }

    leftSignupRef.current = true;
    // 1단계에서의 뒤로가기는 가입 포기다. 이탈 지점을 직접 가리키는 유일한 이벤트다.
    trackEvent("signup_abandon", { step_index: step, step_name: SIGNUP_STEP_NAMES[step] });
    clearTokens();
    // 콜백 경로(/auth/callback · /oauth/kakao)로 들어온 정상 경로. replace 다 —
    // push 면 뒤로가기가 방금 떠난 가입 화면으로 되돌아간다.
    if (initialData) {
      router.replace("/");
      return;
    }
    // 루트("/")에서 화면 안 전환으로 1단계에 온 경우: 라우팅 없이 로그인 화면으로.
    setStep(0);
  };

  /**
   * 안드로이드 하드웨어/제스처 뒤로가기도 화면 안 뒤로 버튼과 같게 동작시킨다.
   * 연결하지 않으면 가입 화면의 뒤로가기가 웹뷰 히스토리를 소비하는데, 앱은 로그인
   * 직후 `replace` 로 이 화면에 들어와 뒤에 남는 것이 없다 — 그대로 앱이 종료됐다.
   * 모달·바텀시트가 떠 있으면 그쪽이 스택 위라 먼저 닫힌다.
   */
  useBackClose(step >= 1, goPrevStep);

  /**
   * iOS 가장자리 스와이프(웹뷰 히스토리 뒤로가기)도 같게 동작시킨다. 스와이프는 JS 를 거치지 않고
   * 웹뷰 히스토리를 되감는데, 네이티브 로그인은 로그인 화면을 `replace` 로 갈아 끼우고 이 화면에
   * 들어와 히스토리에 뒤가 없다 — 카카오로 시작한 뒤 1단계에서 스와이프해도 첫 화면(카카오·애플
   * 선택)으로 돌아가지 않았다(QA 2026-10-26). 리다이렉트 로그인이면 반대로 goPrevStep 이 돌지 않은
   * 채 — 가입 미완료 토큰을 든 채 — 카카오 로그인 페이지로 나갔다.
   * 안드로이드 뒤로가기와 같은 순서로, 시트가 떠 있으면 시트만 닫고 아니면 goPrevStep 이다.
   */
  useHistoryBackGuard(step >= 1, () => {
    leftSignupRef.current = false;
    closeTopOverlay();
    return !leftSignupRef.current;
  });

  const handleNext = () => {
    // ✅ 각 단계별 Ref 검증 로직 분리
    if (step === 1) {
      if (step2Ref.current && !step2Ref.current.handleSubmit()) return;
    } else if (step === 2) {
      // 등록은 Q10 필수다. 참조가 비었다고 검증을 건너뛰지 않는다.
      const step3 = step3Ref.current;
      if (!step3 || !step3.handleSubmit()) return;
      void goNextStep(step3.getCurrentValues());
      return;
    }
    void goNextStep();
  };

  const handleSkip = () => {
    if (step === 2) {
      showToast(
        <div>
           <Body2Normal $color="white" style={{ fontSize: "14px" }}>매칭 신청을 위해 프로필이 필요해요.</Body2Normal>
           <Body2Normal $color="white" style={{ fontSize: "14px" }}>나중에 꼭 완료해주세요!</Body2Normal>
        </div>,
        "none",
        {
          id: "confirm-msg",
          actionLabel: "확인",
          actionColor: "var(--color-semantic-inverse-primary)",
          onAction: () => {
            removeToast("confirm-msg");
            goNextStep();
          },
          duration: 5000
        }
      );
    }
  };

  // --- Render ---
  const renderStepContent = () => {
    // 기존 회원이면 렌더링 하지 않음 (useEffect에서 리다이렉트)
    if (initialData?.isRegistered) return null;

    switch (step) {
      case 0:
        return <Step0 onLoginComplete={handleLoginComplete} />;
      case 1:
        return (
          <OnboardingLayout
            step={1}
            totalSteps={2}
            title="프로필 작성하기"
            variant={controlButton}
            buttonText="다음"
            onNext={handleNext}
            onPrev={goPrevStep}
            scrollDescription
            description={
              <>
                <Label1Normal>
                  나랑 같은 답을 한 사람에게만 정보가 공개돼요.
                </Label1Normal>
                <Label1Normal>디토는 만 19세 이상만 참여할 수 있어요.</Label1Normal>
                <Label1Normal>
                  허위 정보를 기재하면 신고당할 수 있어요.
                </Label1Normal>
              </>
            }
          >
            <Step2Profile
              ref={step2Ref}
              data={formData}
              onChange={handleInputChange}
              setControlButton={setControlButton}
              emailLocked={providerEmail.length > 0}
              initialNicknameErrors={nicknameConflictErrors}
            />
          </OnboardingLayout>
        );
      case 2:
        return (
          <OnboardingLayout
            step={2}
            totalSteps={2}
            title="소개 노트 작성하기"
            buttonText="다 작성했어요"
            variant={controlButton}
            onNext={handleNext}
            subbuttonText="다음에 할래요"
            onSubAction={handleSkip}
            hideActions={editingIntroAnswer}
            scrollHeader
            onPrev={goPrevStep}
            description={
              <>
                <Label1Normal>
                  대화 상대에게만 공개되는 나만의 소개 노트예요.
                </Label1Normal>
                <Label1Normal>
                  작성한 내용이 많을 수록 더 진솔하게 다가갈 수 있어요.
                </Label1Normal>
              </>
            }
          >
            <Step3Intro
              ref={step3Ref}
              data={formData}
              onChange={handleInputChange}
              setControlButton={setControlButton}
              onEditingChange={setEditingIntroAnswer}
              stickyProgress
            />
          </OnboardingLayout>
        );
      default:
        return null;
    }
  };

  return renderStepContent();
}
