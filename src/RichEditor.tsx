import {
  BlockTypeSelect,
  BoldItalicUnderlineToggles,
  CodeToggle,
  CreateLink,
  DiffSourceToggleWrapper,
  InsertCodeBlock,
  InsertImage,
  InsertTable,
  InsertThematicBreak,
  ListsToggle,
  MDXEditor,
  Separator,
  UndoRedo,
  codeBlockPlugin,
  codeMirrorPlugin,
  diffSourcePlugin,
  headingsPlugin,
  imagePlugin,
  linkDialogPlugin,
  linkPlugin,
  listsPlugin,
  markdownShortcutPlugin,
  quotePlugin,
  tablePlugin,
  thematicBreakPlugin,
  toolbarPlugin,
} from "@mdxeditor/editor";
import "@mdxeditor/editor/style.css";

/**
 * WYSIWYG markdown editor (MDXEditor). The text is stored as markdown.
 * "Source" in the toolbar switches to raw markdown. If the markdown can't be
 * parsed for rich editing, onParseError fires and the parent falls back to a textarea.
 */
export default function RichEditor({
  markdown,
  onChange,
  onParseError,
}: {
  markdown: string;
  onChange: (markdown: string) => void;
  onParseError: (error: string) => void;
}) {
  return (
    <MDXEditor
      className="dark-theme rich-editor"
      contentEditableClassName="markdown rich-content"
      markdown={markdown}
      onChange={(md, initialNormalize) => {
        if (!initialNormalize) onChange(md);
      }}
      onError={({ error }) => onParseError(error)}
      autoFocus
      placeholder="Start writing… (type ## for a heading, - for a list)"
      suppressHtmlProcessing
      plugins={[
        headingsPlugin(),
        listsPlugin(),
        quotePlugin(),
        thematicBreakPlugin(),
        linkPlugin(),
        linkDialogPlugin(),
        imagePlugin(),
        tablePlugin(),
        codeBlockPlugin({ defaultCodeBlockLanguage: "" }),
        codeMirrorPlugin({
          codeBlockLanguages: { "": "Plain", js: "JavaScript", ts: "TypeScript", py: "Python", sql: "SQL", json: "JSON", bash: "Shell" },
        }),
        diffSourcePlugin({ viewMode: "rich-text" }),
        markdownShortcutPlugin(),
        toolbarPlugin({
          toolbarContents: () => (
            <DiffSourceToggleWrapper options={["rich-text", "source"]}>
              <UndoRedo />
              <Separator />
              <BlockTypeSelect />
              <BoldItalicUnderlineToggles />
              <CodeToggle />
              <Separator />
              <ListsToggle />
              <Separator />
              <CreateLink />
              <InsertImage />
              <InsertTable />
              <InsertCodeBlock />
              <InsertThematicBreak />
            </DiffSourceToggleWrapper>
          ),
        }),
      ]}
    />
  );
}
