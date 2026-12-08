import { Fragment } from "react";

function fold(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase();
}

function differsByOneEdit(word: string, token: string) {
  if (Math.abs(word.length - token.length) > 1) return false;

  let first = 0;
  while (first < word.length && word[first] === token[first]) first += 1;
  const wordRest = word.slice(first);
  const tokenRest = token.slice(first);

  if (wordRest.length > tokenRest.length)
    return wordRest.slice(1) === tokenRest;
  if (tokenRest.length > wordRest.length)
    return tokenRest.slice(1) === wordRest;

  const transposed =
    wordRest[0] === tokenRest[1] &&
    wordRest[1] === tokenRest[0] &&
    wordRest.slice(2) === tokenRest.slice(2);
  return wordRest.slice(1) === tokenRest.slice(1) || transposed;
}

export function SearchMatch({
  title,
  query,
}: {
  title: string;
  query: string;
}) {
  const tokens = fold(query).match(/[\p{L}\p{N}]+/gu) ?? [];
  return title.split(/([\p{L}\p{M}\p{N}]+)/gu).map((part, index) => {
    const word = fold(part);
    const matches =
      index % 2 === 1 &&
      tokens.some(
        (token) =>
          word.includes(token) ||
          (token.length >= 4 && differsByOneEdit(word, token)),
      );
    return matches ? (
      <mark
        key={index}
        className="rounded-sm bg-primary/20 font-bold text-current"
      >
        {part}
      </mark>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    );
  });
}
