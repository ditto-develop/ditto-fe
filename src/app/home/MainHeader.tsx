"use client";

import { useRouter } from "next/navigation";
import styled from "styled-components";

import { useNotificationBellDot } from "@/features/notification/hooks/useNotificationBellDot";
import { SETTINGS_EXTERNAL_LINKS } from "@/features/settings/model/externalLinks";
import { useTesterModeTap } from "@/shared/lib/hooks/useTesterModeTap";

const Header = styled.div`
    display: flex;
    /*
     * 다른 화면의 상단 내비와 같은 56px(로고 32 + 위아래 12). Figma 2.1 Home 의 Top Navigation.
     * 앱에서는 상태바가 웹뷰 위에 겹친다. 웹에서는 env()가 0이라 12px 그대로다.
     */
    padding: calc(12px + env(safe-area-inset-top, 0px)) 16px 12px;
    justify-content: space-between;
    align-items: flex-start;
`;

/*
 * Figma 3177:34042(Leading Button 의 Shape). 60×32 박스 가운데에 워드마크를 46×22 로 둔다.
 * 박스 높이 32 는 그대로라 헤더 56px 도 그대로다.
 */
const LogoBox = styled.div`
    display: flex;
    align-items: center;
    justify-content: center;
    width: 60px;
    height: 32px;
    /* 테스터 모드 토글(useTesterModeTap)용으로 눌리는 영역이다. 연타해도 글자 선택·탭 하이라이트가 뜨지 않게 한다. */
    user-select: none;
    -webkit-tap-highlight-color: transparent;
`;

const Logo = styled.img`
    display: block;
    height: 22px;
`;

const Actions = styled.div`
    display: flex;
    align-items: center;
    gap: var(--space-3);
`;

/** 노션 가이드(설정 > 가이드와 같은 문서)를 연다. 기획 요청(12/3) "홈화면 헤더에 가이드 추가". */
const GuideButton = styled.button`
    padding: var(--space-1) 0 0;
    border: none;
    background: none;
    cursor: pointer;
    font-size: var(--typography-label-1-normal-font-size);
    font-weight: var(--typography-label-1-normal-font-weight);
    line-height: var(--typography-label-1-normal-line-height);
    letter-spacing: var(--typography-label-1-normal-letter-spacing);
    color: var(--color-semantic-label-neutral);
`;

const AlarmButton = styled.button`
    position: relative;
    padding-top: 4px;
    border: none;
    background: none;
    cursor: pointer;
    display: flex;
    align-items: center;
`;

const AlarmIcon = styled.img`
    display: block;
`;

/** 마지막으로 벨을 누른 뒤 새 알림이 왔다는 표시(useNotificationBellDot). 종 아이콘의 오른쪽 위에 얹는다. */
const AlarmDot = styled.span`
    position: absolute;
    top: var(--space-1);
    right: 0;
    width: var(--space-2);
    height: var(--space-2);
    border-radius: 50%;
    background-color: var(--color-semantic-status-negative);
`;

export function MainHeader(){
    const router = useRouter();
    const bell = useNotificationBellDot();
    // 숨은 동작이라 버튼으로 드러내지 않는다(접근성 트리에는 그냥 로고 이미지다).
    const handleLogoTap = useTesterModeTap();

    return(
        <Header>
            <LogoBox data-testid="home-logo" onClick={handleLogoTap}>
                <Logo
                    src="/assets/logo/ditto.svg"
                    alt="ditto"
                />
            </LogoBox>

            <Actions>
                <GuideButton
                    type="button"
                    data-testid="home-guide"
                    onClick={() => window.open(SETTINGS_EXTERNAL_LINKS.guide, "_blank", "noopener,noreferrer")}
                >
                    가이드
                </GuideButton>
                <AlarmButton
                    type="button"
                    aria-label="알림"
                    onClick={() => {
                        bell.markSeen();
                        router.push("/notifications");
                    }}
                >
                    <AlarmIcon
                        src='/icons/navigation/alarm.svg'
                        alt=""
                    />
                    {bell.showDot && <AlarmDot data-testid="notification-bell-dot" />}
                </AlarmButton>
            </Actions>
        </Header>
    )
}
