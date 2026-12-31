import { Fragment } from "react";
import { noticeImages, type NoticeImage, type RegionalNotice } from "./api";

// Count Unicode code points, matching Python offsets even after emoji.
export function bodyParts(content: string, images: NoticeImage[]) {
  const chars = Array.from(content);
  let start = 0;
  const parts: (string | NoticeImage)[] = [];
  for (const image of images) {
    parts.push(chars.slice(start, image.offset).join(""), image);
    start = image.offset;
  }
  parts.push(chars.slice(start).join(""));
  return parts;
}

export default function NoticeBody({ notice }: { notice: RegionalNotice }) {
  return <div className="notice-body-text">
    {bodyParts(notice.content, noticeImages(notice)).map((part, index) =>
      typeof part === "string" ? <Fragment key={index}>{part}</Fragment>
        : <img key={part.id} src={part.src} alt="공지 사진" />)}
  </div>;
}
