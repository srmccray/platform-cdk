import { describe, it } from "node:test";
import { buildMovieRankingV2Stack } from "../support/consumers";
import { assertConsumerParity } from "./shared";

describe("movie-ranking-v2 parity", () => {
  it("MovieRankingV2Stack reproduces every logical ID, property and output from public exports", () => {
    assertConsumerParity(buildMovieRankingV2Stack, "MovieRankingV2Stack", "movie");
  });
});
