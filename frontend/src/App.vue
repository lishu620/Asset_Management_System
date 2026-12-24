<template>
  <router-view />
</template>

<script setup>
import { onBeforeUnmount, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth.js';

const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

function handleExpired() {
  auth.clear();
  if (route.meta.requiresAuth) {
    router.push({ path: '/login', query: { redirect: route.fullPath } });
  }
}

onMounted(() => window.addEventListener('auth:expired', handleExpired));
onBeforeUnmount(() => window.removeEventListener('auth:expired', handleExpired));
</script>
