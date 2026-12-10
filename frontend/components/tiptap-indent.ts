import { Extension } from "@tiptap/core";
import { goToNextCell } from "prosemirror-tables";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    indent: {
      indent: () => ReturnType;
      outdent: () => ReturnType;
    };
  }
}

export interface IndentOptions {
  types: string[];
  min: number;
  max: number;
  stepEm: number;
}

const DEFAULT_OPTIONS: IndentOptions = {
  types: ["paragraph", "heading", "listItem"],
  min: 0,
  max: 8,
  stepEm: 2,
};

const hasAncestor = ($pos: any, names: string[]): boolean => {
  for (let i = $pos.depth; i > 0; i--) {
    if (names.includes($pos.node(i).type.name)) return true;
  }
  return false;
};

export const Indent = Extension.create<IndentOptions>({
  name: "indent",

  addOptions() {
    return { ...DEFAULT_OPTIONS };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) =>
              parseInt(element.getAttribute("data-indent") || "0", 10) || 0,
            renderHTML: (attributes) => {
              const level = Math.max(
                this.options.min,
                Math.min(this.options.max, Number(attributes.indent) || 0),
              );
              if (!level) return {};
              return {
                "data-indent": String(level),
                style: `margin-left: ${level * this.options.stepEm}em;`,
              };
            },
          },
        },
      },
    ];
  },

  addCommands() {
    const clamp = (value: number) =>
      Math.max(this.options.min, Math.min(this.options.max, value));

    const change =
      (delta: number) =>
      () =>
      ({ tr, state, dispatch, commands }: any) => {
        const { $from, $to } = state.selection;

        // Lists: first try real nesting (sink/lift). The first item of a list
        // cannot sink, so fall through to the free margin indent below.
        if (hasAncestor($from, ["bulletList", "orderedList", "listItem"])) {
          const listChanged =
            delta > 0
              ? commands.sinkListItem("listItem")
              : commands.liftListItem("listItem");
          if (listChanged) return true;
        }

        // Indent every selected block, not just the block at the cursor.
        let changed = false;
        state.doc.nodesBetween($from.pos, $to.pos, (node: any, pos: number) => {
          if (!this.options.types.includes(node.type.name)) return;

          const current = Number(node.attrs.indent) || 0;
          const next = clamp(current + delta);
          if (next === current) return;

          tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
          changed = true;

          // For a list item, don't also indent the paragraphs inside it.
          if (node.type.name === "listItem") return false;
        });

        if (changed && dispatch) dispatch(tr);
        return changed;
      };

    return {
      indent: change(1),
      outdent: change(-1),
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => {
        const $from = this.editor.state.selection.$from;
        if (hasAncestor($from, ["table", "tableRow", "tableCell", "tableHeader"])) {
          return (
            this.editor.commands.command(({ state, dispatch }) =>
              goToNextCell(1)(state, dispatch),
            ) || true
          );
        }
        return this.editor.commands.indent() || true;
      },
      "Shift-Tab": () => {
        const $from = this.editor.state.selection.$from;
        if (hasAncestor($from, ["table", "tableRow", "tableCell", "tableHeader"])) {
          return (
            this.editor.commands.command(({ state, dispatch }) =>
              goToNextCell(-1)(state, dispatch),
            ) || true
          );
        }
        return this.editor.commands.outdent() || true;
      },
    };
  },
});
