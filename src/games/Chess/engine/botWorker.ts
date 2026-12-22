import { findBestMove } from "./chessAI";
import type { BotWorkerRequest, BotWorkerResponse } from "../types";

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<BotWorkerRequest>) => void) | null;
  postMessage: (message: BotWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<BotWorkerRequest>) => {
  const { requestId, fen, difficulty, seed } = event.data;
  const result = findBestMove(fen, difficulty, seed);

  const response: BotWorkerResponse = {
    requestId,
    move: result.move,
    evalCp: result.evalCp,
    depthReached: result.depthReached,
  };

  workerScope.postMessage(response);
};
