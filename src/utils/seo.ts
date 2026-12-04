/** Name of the site, used as the suffix of every page title. */
export const SITE_NAME = "Fabian Kirschner";

/** Tagline shown on the home page; together with the site name it forms the home page title. */
export const SITE_TAGLINE = "A software developer branching out";

/** Meta description of the home page and fallback for every page without its own description. */
export const SITE_DESCRIPTION =
  "Personal website of Fabian Kirschner, a software developer branching out. Blog posts and projects about software, Linux, homeservers, local AI and hardware.";

/** Search engines show roughly this many characters of a meta description. */
const DESCRIPTION_MAX_LENGTH = 160;

/**
 * Builds the content of the `<title>` tag. This is the only place where the final title string is put together.
 *
 * - with a page title: "<Page title> | Fabian Kirschner"
 * - without one (home page): "Fabian Kirschner | A software developer branching out"
 */
export function buildPageTitle(pageTitle?: string): string {
  const trimmed = pageTitle?.trim();
  return trimmed
    ? `${trimmed} | ${SITE_NAME}`
    : `${SITE_NAME} | ${SITE_TAGLINE}`;
}

/**
 * Generates a plain-text excerpt from a markdown document, to be used as meta description when a page has none.
 *
 * Takes the first real paragraph (headings, lists, quotes, code blocks, images, tables and HTML are skipped),
 * strips the markdown syntax and cuts the text at a word boundary so that it is at most `maxLength` characters long.
 * Returns an empty string if the document contains no paragraph.
 */
export function excerptFromMarkdown(
  markdown: string,
  maxLength: number = DESCRIPTION_MAX_LENGTH,
): string {
  const blocks = markdown
    .replace(/\r\n/g, "\n")
    .replace(/^ {0,3}(```|~~~)[\s\S]*?(^ {0,3}\1.*$|(?![\s\S]))/gm, "\n") // fenced code blocks
    .split(/\n\s*\n/);

  for (const block of blocks) {
    if (!isParagraph(block.trim())) {
      continue;
    }
    const text = stripMarkdownSyntax(block);
    if (text !== "") {
      return truncateAtWordBoundary(text, maxLength);
    }
  }
  return "";
}

function isParagraph(block: string): boolean {
  if (block === "") {
    return false;
  }
  const notAParagraph = [
    /^#{1,6}(\s|$)/, // heading
    /^>/, // blockquote
    /^[-*+]\s/, // unordered list
    /^\d+[.)]\s/, // ordered list
    /^([-*_])(\s*\1){2,}\s*$/, // horizontal rule
    /^\|/, // table
    /^</, // HTML
    /^!\[[^\]]*\]\([^)]*\)$/, // image on its own
  ];
  return !notAParagraph.some((pattern) => pattern.test(block));
}

function stripMarkdownSyntax(text: string): string {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1") // links
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1") // reference links
    .replace(/<[^>]+>/g, "") // HTML tags and autolinks
    .replace(/`([^`]+)`/g, "$1") // code spans
    .replace(/(\*\*|__)(.+?)\1/g, "$2") // bold
    .replace(/\*(?!\s)(.+?)(?<!\s)\*/g, "$1") // emphasis with *
    .replace(/(?<!\w)_(.+?)_(?!\w)/g, "$1") // emphasis with _
    .replace(/~~(.+?)~~/g, "$1") // strikethrough
    .replace(/\\([\\`*_{}[\]()#+\-.!>~|])/g, "$1") // escaped characters
    .replace(/\s+/g, " ")
    .trim();
}

function truncateAtWordBoundary(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  const ellipsis = "…";
  const cut = text.slice(0, maxLength - ellipsis.length + 1); // one extra character to see if a word ends exactly at the limit
  const lastSpace = cut.lastIndexOf(" ");
  const words = lastSpace > 0 ? cut.slice(0, lastSpace) : cut.slice(0, -1);
  return words.replace(/[\s.,;:!?–—-]+$/, "") + ellipsis;
}
