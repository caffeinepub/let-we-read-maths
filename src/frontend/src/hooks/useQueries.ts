import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Difficulty } from "../backend.d";
import { useActor } from "./useActor";

export function useGetAllBestScores() {
  const { actor, isFetching } = useActor();
  return useQuery({
    queryKey: ["best-scores"],
    queryFn: async () => {
      if (!actor) return [];
      return actor.getAllBestScores();
    },
    enabled: !!actor && !isFetching,
  });
}

export function useGetBestScore(difficulty: string) {
  const { actor, isFetching } = useActor();
  return useQuery({
    queryKey: ["best-score", difficulty],
    queryFn: async () => {
      if (!actor) return null;
      return actor.getBestScore(difficulty as Difficulty);
    },
    enabled: !!actor && !isFetching,
  });
}

export function useSaveScore() {
  const { actor } = useActor();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (params: {
      difficulty: string;
      score?: number;
      moves?: number;
      timeSeconds?: number;
      time?: number;
    }) => {
      if (!actor) return;
      const score = params.score ?? params.moves ?? 0;
      const timeSeconds = params.timeSeconds ?? params.time ?? 0;
      await actor.saveScore(
        params.difficulty as Difficulty,
        BigInt(score),
        BigInt(timeSeconds),
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["best-scores"] });
      queryClient.invalidateQueries({ queryKey: ["best-score"] });
    },
  });
}
