<script setup lang="ts">
/*
 * Plain CMS text. Blank lines split paragraphs and single newlines become <br>.
 * Two light conventions: a line starting "## " is a heading, and consecutive
 * lines starting "- " form a bullet list. [Text in square brackets] marks a
 * blank still to be filled in. Never HTML.
 */
import { computed } from "vue";
import { paragraphs } from "../lib/data.ts";
import "../styles/prose.css";

const props = withDefaults(defineProps<{ text: string | null | undefined; headingLevel?: "h2" | "h3" }>(), { headingLevel: "h2" });

type Block = { kind: "p"; lines: string[] } | { kind: "h"; text: string } | { kind: "ul"; items: string[] };

const blocks = computed<Block[]>(() => {
  const out: Block[] = [];
  for (const para of paragraphs(props.text)) {
    let current: Block | null = null;
    for (const line of para) {
      const heading = /^##\s+(.+)$/.exec(line);
      const item = /^-\s+(.+)$/.exec(line);
      if (heading) {
        out.push({ kind: "h", text: heading[1] });
        current = null;
      } else if (item) {
        if (current?.kind === "ul") current.items.push(item[1]);
        else out.push((current = { kind: "ul", items: [item[1]] }));
      } else if (current?.kind === "p") current.lines.push(line);
      else out.push((current = { kind: "p", lines: [line] }));
    }
  }
  return out;
});

/** Split a line so [bracketed blanks] can be marked. */
const parts = (line: string) => line.split(/(\[[^\]]+\])/).filter(Boolean).map((text) => ({ text, blank: /^\[[^\]]+\]$/.test(text) }));
</script>

<template>
  <template v-for="(b, i) in blocks" :key="i">
    <component :is="headingLevel" v-if="b.kind === 'h'" class="prose__heading">{{ b.text }}</component>
    <ul v-else-if="b.kind === 'ul'" class="prose__list">
      <li v-for="(item, k) in b.items" :key="k">
        <template v-for="(part, m) in parts(item)" :key="m"><mark v-if="part.blank" class="blank">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
      </li>
    </ul>
    <p v-else>
      <template v-for="(line, j) in b.lines" :key="j">
        <br v-if="j > 0">
        <template v-for="(part, m) in parts(line)" :key="m"><mark v-if="part.blank" class="blank">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template>
      </template>
    </p>
  </template>
</template>
