export type Point = {
  x: number;
  y: number;
};

export type CutLine = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export type GradeKey = 'razor' | 'sharp' | 'close' | 'rough';

export type GradeInfo = {
  key: GradeKey;
  label: string;
  emoji: string;
};

export type PuzzleRound = {
  roundIndex: number;
  label: string;
  shapeName: string;
  polygon: Point[];
  targetSmall: number;
  targetLarge: number;
};

export type PuzzleMode = 'daily' | 'ugc';

export type PuzzleDefinition = {
  id: string;
  mode: PuzzleMode;
  puzzleNumber: number;
  dateUtc: string;
  title: string;
  author?: string;
  rounds: PuzzleRound[];
};

export type SlicePiece = {
  polygon: Point[];
  area: number;
  percent: number;
  centroid: Point;
  normalSign: 1 | -1;
};

export type SliceErrorReason =
  | 'too_short'
  | 'missed'
  | 'incomplete'
  | 'multiple_pieces'
  | 'sliver';

export type SliceResult =
  | {
      valid: true;
      pieces: [SlicePiece, SlicePiece];
      intersections: [Point, Point];
      normal: Point;
      smallPercent: number;
      largePercent: number;
      error: number;
      score: number;
      grade: GradeInfo;
    }
  | {
      valid: false;
      reason: SliceErrorReason;
      message: string;
    };

export type RoundSubmissionRecord = {
  roundIndex: number;
  cutLine: CutLine;
  smallPercent: number;
  largePercent: number;
  targetSmall: number;
  targetLarge: number;
  error: number;
  score: number;
  grade: GradeInfo;
};

export type LeaderboardEntry = {
  rank: number;
  username: string;
  score: number;
};

export type UserCompletion = {
  totalScore: number;
  title: string;
  rounds: RoundSubmissionRecord[];
  rank: number;
  percentile: number;
  medianScore: number;
  totalPlayers: number;
  streak: number;
  bestStreak: number;
  bestScore?: number;
  gamesPlayed?: number;
  isNewBest?: boolean;
  sharedComment: boolean;
  completedAt: string;
};

export type InitPayload = {
  postId: string;
  subredditName: string;
  username: string;
  puzzle: PuzzleDefinition;
  playerCount: number;
  topLeader: LeaderboardEntry | null;
  topLeaderboard: LeaderboardEntry[];
  streak: number;
  bestStreak: number;
  completion: UserCompletion | null;
  crowdCutsByRound: Record<number, CutLine[]>;
};

export type SubmitRoundRequest = {
  roundIndex: number;
  cutLine: CutLine;
};

export type SubmitRoundResponse = {
  round: RoundSubmissionRecord;
  crowdCuts: CutLine[];
};

export type CompleteRequest = {
  rounds: Array<{
    roundIndex: number;
    cutLine: CutLine;
  }>;
};

export type CompleteResponse = {
  completion: UserCompletion;
  crowdCutsByRound: Record<number, CutLine[]>;
  topLeaderboard: LeaderboardEntry[];
};

export type ShareCommentResponse = {
  commentId: string;
  text: string;
};

export type SubscribeResponse = {
  subscribed: boolean;
};

export type CreateUgcRequest = {
  title: string;
  polygon: Point[];
  targetSmall: number;
};

export type CreateUgcResponse = {
  postId: string;
  postUrl: string;
};

export type UgcPostData = {
  mode: 'ugc';
  title: string;
  author: string;
  polygon: Point[];
  targetSmall: number;
  createdAt: string;
};

export type DailyPostData = {
  mode: 'daily';
  dateUtc: string;
  puzzleNumber: number;
};

export type ApiErrorResponse = {
  status: 'error';
  message: string;
};
