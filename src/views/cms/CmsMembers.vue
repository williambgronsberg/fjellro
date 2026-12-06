<script setup lang="ts">
/* Admin: invite cabin owners by Google email, and remove them. */
import { reactive } from "vue";
import { inviteMember, listMembers, myCabins, removeMember, type MemberRow } from "../../cms/api.ts";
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
  if (owned(m.email).length) return notify("Gi hyttene til en annen eier før du fjerner denne personen.", "error");
  if (!window.confirm(`Fjerne ${m.email}? De mister tilgangen til CMS-et.`)) return;
  const ok = await attempt(() => removeMember(m.email), "Fjernet.");
  if (ok !== undefined) reload();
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
        <span><strong>{{ m.name || m.email }}</strong><span v-if="m.name" class="muted"> {{ m.email }}</span></span>
        <span class="cms-badge">{{ m.role === "admin" ? "administrator" : "hytteeier" }}</span>
        <span class="muted">{{ owned(m.email).length }} {{ owned(m.email).length === 1 ? "hytte" : "hytter" }}</span>
        <button v-if="m.email !== session.email" class="cms-button cms-button--danger cms-button--small" type="button" :aria-label="`Fjern ${m.email}`" @click="remove(m)">Fjern</button>
        <span v-else class="muted">(deg)</span>
      </li>
    </ul>
  </section>
</template>
