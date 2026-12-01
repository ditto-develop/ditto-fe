import type { ChatMessage, ChatParentMessage } from "@/features/chat/model/types";
import { listQuizMessages } from "@/mocks/recordsData";

/*
 * 답장(인용) 목업. 1:1 은 방 1, 그룹은 방 3.
 * - 최근 답장: 첫 페이지에 섞인다. 원문은 이미 불러온 글·사진·질문 카드다.
 * - 오래된 원문: 첫 페이지에 없고 cursor·fromMessageId 조회로만 나온다. 이 원문을 인용한 답장을 누르면
 *   fromMessageId 조회를 거쳐 건너뛴다.
 */

type MessageSeed = Pick<ChatMessage, "id" | "roomId" | "senderId" | "messageType" | "content" | "createdAt"> &
  Partial<Pick<ChatMessage, "imageUrl" | "parentMessage">>;

function message(seed: MessageSeed): ChatMessage {
  return { imageUrl: null, parentMessage: null, unreadCount: 0, ...seed };
}

function parentOf(original: ChatMessage): ChatParentMessage {
  return {
    id: original.id,
    senderId: original.senderId ?? 0,
    messageType: original.messageType,
    content: original.content,
    imageUrl: original.imageUrl,
  };
}

const ONE_ON_ONE_ARCHIVE: ChatMessage[] = [
  message({
    id: 5,
    roomId: 1,
    senderId: 1,
    messageType: "TEXT",
    content: "혹시 성수 쪽 좋아하세요? 가 보고 싶은 전시가 있어요.",
    createdAt: "2026-06-05 09:10:00",
  }),
  message({
    id: 6,
    roomId: 1,
    senderId: 2,
    messageType: "TEXT",
    content: "좋아요, 한 번도 안 가 봤어요!",
    createdAt: "2026-06-05 09:12:00",
  }),
];

const ONE_ON_ONE_TEXT_ORIGINAL = message({
  id: 28,
  roomId: 1,
  senderId: 1,
  messageType: "TEXT",
  content: "반갑습니다! 주말에 시간 괜찮으세요?",
  createdAt: "2026-06-05 16:55:00",
});

const ONE_ON_ONE_IMAGE_ORIGINAL = message({
  id: 29,
  roomId: 1,
  senderId: 1,
  messageType: "IMAGE",
  content: "chat/1/mock-object-key",
  imageUrl: "/assets/avatar/m3.png",
  createdAt: "2026-06-05 16:58:00",
});

function quizCardOriginal(): ChatMessage | null {
  return listQuizMessages(1).find((item) => item.messageType === "QUIZ_CARD") ?? null;
}

function oneOnOneReplies(): ChatMessage[] {
  const quizCard = quizCardOriginal();
  return [
    message({
      id: 31,
      roomId: 1,
      senderId: 2,
      messageType: "TEXT",
      content: "토요일 오후 괜찮아요!",
      createdAt: "2026-06-05 17:01:00",
      parentMessage: parentOf(ONE_ON_ONE_TEXT_ORIGINAL),
    }),
    message({
      id: 32,
      roomId: 1,
      senderId: 2,
      messageType: "TEXT",
      content: "사진 분위기 너무 좋네요. 어디예요?",
      createdAt: "2026-06-05 17:02:00",
      parentMessage: parentOf(ONE_ON_ONE_IMAGE_ORIGINAL),
    }),
    ...(quizCard
      ? [
          message({
            id: 33,
            roomId: 1,
            senderId: 1,
            messageType: "TEXT",
            content: "저도 후추요. 이름이 귀여워서요 ㅎㅎ",
            createdAt: "2026-06-05 17:03:00",
            parentMessage: parentOf(quizCard),
          }),
        ]
      : []),
    message({
      id: 34,
      roomId: 1,
      senderId: 2,
      messageType: "IMAGE",
      content: "chat/1/mock-reply-image",
      imageUrl: "/assets/avatar/f2.png",
      createdAt: "2026-06-05 17:04:00",
      parentMessage: parentOf(ONE_ON_ONE_ARCHIVE[0]),
    }),
  ];
}

const GROUP_ARCHIVE: ChatMessage[] = [
  message({
    id: 12,
    roomId: 3,
    senderId: 3,
    messageType: "TEXT",
    content: "다들 좋아하는 보드게임 있어요?",
    createdAt: "2026-06-05 09:00:00",
  }),
];

const GROUP_IMAGE_ORIGINAL = message({
  id: 46,
  roomId: 3,
  senderId: 2,
  messageType: "IMAGE",
  content: "chat/3/mock-object-key",
  imageUrl: "/assets/avatar/f3.png",
  createdAt: "2026-06-05 18:40:00",
});

const GROUP_REPLIES: ChatMessage[] = [
  GROUP_IMAGE_ORIGINAL,
  message({
    id: 47,
    roomId: 3,
    senderId: 3,
    messageType: "TEXT",
    content: "여기 지난번에 가 봤는데 좋았어요!",
    createdAt: "2026-06-05 18:41:00",
    parentMessage: parentOf(GROUP_IMAGE_ORIGINAL),
  }),
  message({
    id: 48,
    roomId: 3,
    senderId: 1,
    messageType: "TEXT",
    content: "저도 토요일 괜찮아요.",
    createdAt: "2026-06-05 18:42:00",
    parentMessage: {
      id: 41,
      senderId: 2,
      messageType: "TEXT",
      content: "반가워요! 이번 주말 시간 어떠세요?",
      imageUrl: null,
    },
  }),
  message({
    id: 49,
    roomId: 3,
    senderId: 2,
    messageType: "TEXT",
    content: "저는 루미큐브요!",
    createdAt: "2026-06-05 18:43:00",
    parentMessage: parentOf(GROUP_ARCHIVE[0]),
  }),
];

/** 첫 페이지에 섞을 최근 답장. */
export function listReplyMessages(roomId: number): ChatMessage[] {
  if (roomId === 1) return oneOnOneReplies();
  if (roomId === 3) return GROUP_REPLIES;
  return [];
}

/** 첫 페이지에는 없고 과거 조회(cursor·fromMessageId)로만 나오는 메시지. */
export function listArchivedMessages(roomId: number): ChatMessage[] {
  if (roomId === 1) return ONE_ON_ONE_ARCHIVE;
  if (roomId === 3) return GROUP_ARCHIVE;
  return [];
}
