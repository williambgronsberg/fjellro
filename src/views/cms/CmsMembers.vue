<script setup lang="ts">
/* Admin: invite cabin owners by Google email, change their role, move their cabins, remove them. */
import { reactive } from "vue";
import { inviteMember, listMembers, myCabins, reassignCabins, removeMember, setMemberRole, type MemberRow } from "../../cms/api.ts";
import { askConfirm } from "../../cms/confirm.ts";
import { session } from "../../cms/session.ts";
import { attempt, notify } from "../../cms/toast.ts";
import { useLoad } from "../../cms/useLoad.ts";

const { data, loading, error, reload } = useLoad(async () => {
  const [members, cabins] = await Promise.all([listMembers(), myCabins()]);
  return { members, cabins };
});
const form = reactive({ email: "", name: "", role: "owner" as MemberRow["role"] });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const owned = (email: string) => (data.value?.cabins || []).filter((c) => c.ownerEmail === email);

async function invite() {
  const email = form.email.trim().toLowerCase();
  if (!EMAIL.test(email)) return notify("Skriv en gyldig e-postadresse.", "error");
  if (data.value?.members.some((m) => m.email === email)) return notify("Denne personen er allerede lagt til.", "error");
  const ok = await attempt(() => inviteMember(email, form.name, form.role), `${email} er lagt til. Be dem logge inn med Google på /cms.`);
  if (ok !== undefined) {
    Object.assign(form, { email: "", name: "", role: "owner" });
    reload();
  }
}
async function remove(m: MemberRow) {
  if (owned(m.email).length) return notify("Flytt hyttene til en annen eier før du fjerner denne personen.", "error");
  if ((await askConfirm({ title: "Fjerne tilgang?", text: `${m.email} mister tilgangen til CMS-et.`, confirm: "Fjern", danger: true })) === null) return;
  const ok = await attempt(() => removeMember(m.email), "Fjernet.");
  if (ok !== undefined) reload();
}

async function changeRole(m: MemberRow, role: MemberRow["role"]) {
  if (role === m.role) return;
  const ok = await attempt(() => setMemberRole(m.email, role), `${m.email} er nå ${role === "admin" ? "administrator" : "hytteeier"}.`);
  await reload();
  return ok;
}

const moveTo = reactive<Record<string, string>>({});
async function moveCabins(m: MemberRow) {
  const target = moveTo[m.email];
  const cabins = owned(m.email);
  if (!target || !cabins.length) return;
  const yes = await askConfirm({
    title: "Flytte hyttene?",
    text: `${cabins.length} ${cabins.length === 1 ? "hytte" : "hytter"} flyttes fra ${m.email} til ${target}. Den nye eieren får tilgang til alle bookinger, gjesteopplysninger og e-poster for hyttene med en gang, og den gamle eieren mister tilgangen.`,
    confirm: "Flytt hyttene",
  });
  if (yes === null) return;
  const ok = await attempt(() => reassignCabins(cabins.map((c) => c.slug), target), `${cabins.length} ${cabins.length === 1 ? "hytte" : "hytter"} flyttet til ${target}.`);
  if (ok !== undefined) {
    moveTo[m.email] = "";
    await reload();
  }
}
</script>

<template>
  <h1 class="cms-title" tabindex="-1">Eiere</h1>
  <p class="cms-lead">Bare personer på denne listen kan logge inn. De logger inn med Google-kontoen som har denne e-postadressen.</p>

  <form class="cms-card" novalidate @submit.prevent="invite">
    <h2 class="cms-card__title">Legg til</h2>
    <div class="cms-grid">
      <div class="cms-field">
        <label for="m-email">Google-e-post</label>
        <input id="m-email" v-model="form.email" type="email" autocomplete="off" required maxlength="254">
      </div>
      <div class="cms-field">
        <label for="m-name">Navn (valgfritt)</label>
        <input id="m-name" v-model="form.name" type="text" maxlength="120">
      </div>
      <div class="cms-field">
        <label for="m-role">Rolle</label>
        <select id="m-role" v-model="form.role">
          <option value="owner">Hytteeier</option>
          <option value="admin">Administrator</option>
        </select>
      </div>
    </div>
    <button class="cms-button" type="submit">Legg til</button>
  </form>

  <p v-if="loading" class="muted" role="status">Laster …</p>
  <div v-else-if="error" class="cms-notice" role="alert"><p>{{ error }}</p></div>
  <section v-else-if="data" class="cms-card">
    <h2 class="cms-card__title">Har tilgang</h2>
    <ul class="cms-list cms-members">
      <li v-for="m in data.members" :key="m.email">
        <span class="cms-cabins__main">
          <strong>{{ m.name || m.email }}</strong>
          <span v-if="m.name" class="cms-members__email">{{ m.email }}</span>
        </span>
        <span v-if="m.email !== session.email" class="cms-members__role cms-members__role--role">
          <label :for="`role-${m.email}`" class="visually-hidden">Rolle for {{ m.email }}</label>
          <select :id="`role-${m.email}`" :value="m.role" @change="changeRole(m, ($event.target as HTMLSelectElement).value as MemberRow['role'])">
            <option value="owner">Hytteeier</option>
            <option value="admin">Administrator</option>
          </select>
        </span>
        <span v-else class="cms-badge">administrator (deg)</span>
        <span class="muted">{{ owned(m.email).length }} {{ owned(m.email).length === 1 ? "hytte" : "hytter" }}</span>
        <span v-if="owned(m.email).length && data.members.length > 1" class="cms-members__role cms-members__role--move">
          <label :for="`move-${m.email}`" class="cms-members__label">Flytt hyttene til</label>
          <select :id="`move-${m.email}`" v-model="moveTo[m.email]">
            <option value="">Velg ny eier …</option>
            <option v-for="o in data.members.filter((x) => x.email !== m.email)" :key="o.email" :value="o.email">{{ o.name || o.email }}</option>
          </select>
          <button class="cms-button cms-button--ghost cms-button--small" type="button" :disabled="!moveTo[m.email]" @click="moveCabins(m)">Flytt</button>
        </span>
        <button v-if="m.email !== session.email" class="cms-button cms-button--danger cms-button--small" type="button" :aria-label="`Fjern ${m.email}`" @click="remove(m)">Fjern</button>
      </li>
    </ul>
  </section>
</template>
