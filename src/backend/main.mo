import Array "mo:core/Array";
import Map "mo:core/Map";
import Order "mo:core/Order";
import Runtime "mo:core/Runtime";

actor {
  type Difficulty = {
    #easy;
    #medium;
    #hard;
  };

  module Difficulty {
    public func compare(d1 : Difficulty, d2 : Difficulty) : Order.Order {
      switch (d1, d2) {
        case (#easy, #easy) { #equal };
        case (#easy, _) { #less };
        case (#medium, #easy) { #greater };
        case (#medium, #medium) { #equal };
        case (#medium, #hard) { #less };
        case (#hard, #hard) { #equal };
        case (#hard, _) { #greater };
      };
    };
  };

  type ScoreEntry = {
    difficulty : Difficulty;
    score : Nat;
    timeSeconds : Nat;
  };

  module ScoreEntry {
    public func compare(entry1 : ScoreEntry, entry2 : ScoreEntry) : Order.Order {
      if (entry1.score > entry2.score) {
        #greater;
      } else if (entry1.score < entry2.score) {
        #less;
      } else if (entry1.timeSeconds < entry2.timeSeconds) {
        #greater;
      } else if (entry1.timeSeconds > entry2.timeSeconds) {
        #less;
      } else {
        #equal;
      };
    };
  };

  let scores = Map.empty<Difficulty, ScoreEntry>();

  func toText(difficulty : Difficulty) : Text {
    switch (difficulty) {
      case (#easy) { "easy" };
      case (#medium) { "medium" };
      case (#hard) { "hard" };
    };
  };

  public shared ({ caller }) func saveScore(difficulty : Difficulty, score : Nat, timeSeconds : Nat) : async () {
    if (score > 10) { Runtime.trap("Score cannot exceed 10.") };
    let newScore = { difficulty; score; timeSeconds };

    switch (scores.get(difficulty)) {
      case (null) {
        scores.add(difficulty, newScore);
      };
      case (?existingScore) {
        switch (ScoreEntry.compare(newScore, existingScore)) {
          case (#less) {};
          case (#equal) {};
          case (#greater) {
            scores.add(difficulty, newScore);
          };
        };
      };
    };
  };

  public query ({ caller }) func getBestScore(difficulty : Difficulty) : async ?ScoreEntry {
    scores.get(difficulty);
  };

  public query ({ caller }) func getAllBestScores() : async [ScoreEntry] {
    scores.values().toArray();
  };
};
