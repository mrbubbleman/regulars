// What a tap does to the screen at once, and what it asks the repo to keep.
import type { Change } from "@/lib/repo";
import { cafeKey } from "@/lib/taste";
import type { Cafe, Comment, Profile, Snapshot } from "@/lib/types";

const without = (people: readonly Profile[], id: string) => people.filter((person) => person.id !== id);

export function likeChange(coffeeId: string, liked: boolean): Change {
  return {
    apply: (snapshot) => {
      const others = snapshot.likes.filter((like) => like.coffeeId !== coffeeId || like.userId !== snapshot.me.id);
      return { ...snapshot, likes: liked ? [...others, { coffeeId, userId: snapshot.me.id }] : others };
    },
    save: (repo) => repo.setLike(coffeeId, liked),
    failed: liked ? "Your like was not saved." : "Your like was not removed.",
  };
}

export function wantChange(cafe: Cafe, wanted: boolean): Change {
  const key = cafeKey(cafe);
  return {
    apply: (snapshot) => {
      const keys = new Map(snapshot.cafes.map((row) => [row.id, cafeKey(row)]));
      const others = snapshot.wants.filter(({ cafeId }) => keys.get(cafeId) !== key);
      if (!wanted) return { ...snapshot, wants: others };
      return {
        ...snapshot,
        // One from a public page is not on my map yet.
        cafes: keys.has(cafe.id) ? snapshot.cafes : [...snapshot.cafes, cafe],
        wants: [{ cafeId: cafe.id, addedAt: new Date().toISOString() }, ...others],
      };
    },
    save: (repo) => repo.setWant({ id: cafe.id }, wanted),
    failed: wanted
      ? `${cafe.name} was not added to Want to try.`
      : `${cafe.name} was not taken off your Want to try list.`,
  };
}

function leave(snapshot: Snapshot, id: string): Snapshot {
  return {
    ...snapshot,
    following: without(snapshot.following, id),
    requested: without(snapshot.requested, id),
    coffees: snapshot.coffees.filter((coffee) => coffee.userId !== id),
    rankings: snapshot.rankings.filter((ranking) => ranking.userId !== id),
  };
}

export function followChange(person: Profile): Change {
  const list = person.visibility === "public" ? "following" : "requested";
  return {
    apply: (snapshot) => ({ ...snapshot, [list]: [...without(snapshot[list], person.id), person] }),
    save: (repo) => repo.follow(person.id),
    failed:
      list === "following" ? `You are not following ${person.name}.` : `Your request to ${person.name} was not sent.`,
  };
}

/** Also withdraws a request. */
export function unfollowChange(person: Profile): Change {
  return {
    apply: (snapshot) => leave(snapshot, person.id),
    save: (repo) => repo.unfollow(person.id),
    failed: `Nothing has changed with ${person.name}.`,
  };
}

export function answerChange(person: Profile, accept: boolean): Change {
  return {
    apply: (snapshot) => ({
      ...snapshot,
      requests: without(snapshot.requests, person.id),
      followers: accept ? [...without(snapshot.followers, person.id), person] : snapshot.followers,
    }),
    save: (repo) => repo.answerRequest(person.id, accept),
    failed: `Your answer to ${person.name} was not saved.`,
  };
}

export function removeFollowerChange(person: Profile): Change {
  return {
    apply: (snapshot) => ({ ...snapshot, followers: without(snapshot.followers, person.id) }),
    save: (repo) => repo.removeFollower(person.id),
    failed: `${person.name} was not removed.`,
  };
}

export function blockChange(person: Profile): Change {
  return {
    apply: (snapshot) => ({
      ...leave(snapshot, person.id),
      followers: without(snapshot.followers, person.id),
      requests: without(snapshot.requests, person.id),
      blocked: [...without(snapshot.blocked, person.id), person],
      comments: snapshot.comments.filter((comment) => comment.author.id !== person.id),
      likes: snapshot.likes.filter((like) => like.userId !== person.id),
    }),
    save: (repo) => repo.block(person.id),
    failed: `${person.name} was not blocked.`,
  };
}

export function unblockChange(person: Profile): Change {
  return {
    apply: (snapshot) => ({ ...snapshot, blocked: without(snapshot.blocked, person.id) }),
    save: (repo) => repo.unblock(person.id),
    failed: `${person.name} is still blocked.`,
  };
}

export function commentChange(comment: Pick<Comment, "id" | "coffeeId" | "text">): Change {
  return {
    apply: (snapshot) => ({
      ...snapshot,
      comments: [
        ...snapshot.comments.filter(({ id }) => id !== comment.id),
        { ...comment, author: snapshot.me, createdAt: new Date().toISOString() },
      ],
    }),
    save: (repo) => repo.addComment(comment),
    failed: "Your comment was not posted.",
  };
}

export function deleteCommentChange(id: string): Change {
  return {
    apply: (snapshot) => ({ ...snapshot, comments: snapshot.comments.filter((comment) => comment.id !== id) }),
    save: (repo) => repo.deleteComment(id),
    failed: "The comment was not deleted.",
  };
}
