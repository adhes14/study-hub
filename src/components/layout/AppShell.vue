<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, RouterLink } from 'vue-router'
import { useSettingsStore } from '@/stores/settingsStore'
import { usePwaStore } from '@/stores/pwaStore'
import { useSyncStore } from '@/stores/syncStore'
import {
  LayoutDashboard,
  Layers,
  SpellCheck,
  Calculator,
  Hash,
  FileText,
  Settings,
  Sun,
  Moon,
  Download,
  X,
  GraduationCap,
  CloudCheck,
  CloudAlert,
  RefreshCw
} from 'lucide-vue-next'
import ToastContainer from './ToastContainer.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import PwaInstallModal from './PwaInstallModal.vue'
import SyncConflictModal from '@/components/sync/SyncConflictModal.vue'

const route = useRoute()
const settingsStore = useSettingsStore()
const pwaStore = usePwaStore()
const syncStore = useSyncStore()

const syncTitle = computed(() => {
  if (syncStore.isSyncing) return 'Syncing with Google Drive…'
  if (syncStore.dirty) return 'Local changes pending sync'
  return 'Google Drive: up to date'
})

const navItems = [
  { to: '/', label: 'Dashboard', shortLabel: 'Home', icon: LayoutDashboard, accent: 'var(--primary)' },
  { to: '/flashcards', label: 'Flashcards', shortLabel: 'Cards', icon: Layers, accent: 'var(--accent-flashcards)' },
  { to: '/spelling', label: 'Spelling Bee', shortLabel: 'Spell', icon: SpellCheck, accent: 'var(--accent-spelling)' },
  { to: '/math', label: 'Math Practice', shortLabel: 'Math', icon: Calculator, accent: 'var(--accent-math)' },
  { to: '/numbers', label: 'English Numbers', shortLabel: 'Numbers', icon: Hash, accent: 'var(--accent-numbers)' },
  { to: '/notes', label: 'Markdown Notes', shortLabel: 'Notes', icon: FileText, accent: 'var(--accent-notes)' }
]

const currentTitle = computed(() => {
  const path = route.path
  if (path === '/') return 'Dashboard'
  if (path.startsWith('/flashcards')) return 'Flashcards'
  if (path.startsWith('/spelling')) return 'Spelling Bee'
  if (path.startsWith('/math')) return 'Math Practice'
  if (path.startsWith('/numbers')) return 'English Numbers'
  if (path.startsWith('/notes')) return 'Markdown Notes'
  if (path.startsWith('/settings')) return 'Settings'
  return 'StudyHub'
})

function isActive(to: string): boolean {
  if (to === '/') return route.path === '/'
  return route.path.startsWith(to)
}
</script>

<template>
  <div class="app-shell">
    <!-- Desktop Sidebar -->
    <aside class="desktop-sidebar" aria-label="Primary navigation">
      <div class="sidebar-brand">
        <div class="brand-logo">
          <GraduationCap :size="22" />
        </div>
        <div>
          <div class="brand-name">StudyHub</div>
          <div class="brand-sub">Learning Studio</div>
        </div>
      </div>

      <nav class="sidebar-nav">
        <RouterLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="sidebar-link"
          :class="{ 'is-active': isActive(item.to) }"
          :style="{ '--item-accent': item.accent }"
        >
          <component :is="item.icon" :size="19" />
          <span>{{ item.label }}</span>
        </RouterLink>
      </nav>

      <div class="sidebar-footer">
        <button
          v-if="pwaStore.canShowInstallAction"
          type="button"
          class="sidebar-install-btn"
          @click="pwaStore.triggerInstall()"
        >
          <Download :size="17" />
          <span>Install App</span>
        </button>

        <RouterLink
          v-if="syncStore.isConfigured"
          :to="{ path: '/settings', hash: '#google-drive-sync' }"
          class="sidebar-link"
          :title="syncTitle"
        >
          <RefreshCw v-if="syncStore.isSyncing" :size="19" class="sync-spin" />
          <CloudAlert v-else-if="syncStore.dirty" :size="19" class="sync-warn" />
          <CloudCheck v-else :size="19" class="sync-ok" />
          <span>{{ syncStore.dirty ? 'Sync pending' : 'Drive synced' }}</span>
        </RouterLink>

        <RouterLink
          to="/settings"
          class="sidebar-link"
          :class="{ 'is-active': isActive('/settings') }"
          style="--item-accent: var(--primary)"
        >
          <Settings :size="19" />
          <span>Settings & Backup</span>
        </RouterLink>

        <button
          type="button"
          class="theme-toggle-btn"
          @click="settingsStore.toggleLightDark()"
        >
          <Sun v-if="settingsStore.resolvedTheme === 'dark'" :size="18" />
          <Moon v-else :size="18" />
          <span>{{ settingsStore.resolvedTheme === 'dark' ? 'Light Mode' : 'Dark Mode' }}</span>
        </button>
      </div>
    </aside>

    <!-- Mobile Top Header -->
    <header class="mobile-header">
      <div class="mobile-header-left">
        <div class="brand-logo sm">
          <GraduationCap :size="18" />
        </div>
        <span class="mobile-header-title">{{ currentTitle }}</span>
      </div>
      <div class="mobile-header-actions">
        <button
          v-if="pwaStore.canShowInstallAction"
          type="button"
          class="icon-btn"
          aria-label="Install app"
          @click="pwaStore.triggerInstall()"
        >
          <Download :size="18" />
        </button>
        <button
          type="button"
          class="icon-btn"
          aria-label="Toggle theme"
          @click="settingsStore.toggleLightDark()"
        >
          <Sun v-if="settingsStore.resolvedTheme === 'dark'" :size="18" />
          <Moon v-else :size="18" />
        </button>
        <RouterLink
          v-if="syncStore.isConfigured"
          :to="{ path: '/settings', hash: '#google-drive-sync' }"
          class="icon-btn"
          :aria-label="syncTitle"
        >
          <RefreshCw v-if="syncStore.isSyncing" :size="18" class="sync-spin" />
          <CloudAlert v-else-if="syncStore.dirty" :size="18" class="sync-warn" />
          <CloudCheck v-else :size="18" class="sync-ok" />
        </RouterLink>
        <RouterLink
          to="/settings"
          class="icon-btn"
          :class="{ 'is-active': isActive('/settings') }"
          aria-label="Settings"
        >
          <Settings :size="18" />
        </RouterLink>
      </div>
    </header>

    <!-- Main Workspace -->
    <main class="main-content">
      <div v-if="pwaStore.canShowInstallAction" class="pwa-banner">
        <div class="pwa-banner-info">
          <Download :size="18" />
          <span>Install <strong>StudyHub</strong> as an offline app on your device.</span>
        </div>
        <div class="pwa-banner-actions">
          <button type="button" class="btn-primary btn-sm" @click="pwaStore.triggerInstall()">
            Install
          </button>
          <button
            type="button"
            class="btn-ghost btn-sm"
            aria-label="Dismiss install banner"
            @click="pwaStore.dismissBanner()"
          >
            <X :size="15" />
          </button>
        </div>
      </div>

      <div class="content-container">
        <slot />
      </div>
    </main>

    <!-- Mobile Bottom Navigation -->
    <nav class="mobile-bottom-nav" aria-label="Mobile navigation">
      <RouterLink
        v-for="item in navItems"
        :key="item.to"
        :to="item.to"
        class="bottom-nav-link"
        :class="{ 'is-active': isActive(item.to) }"
        :style="{ '--item-accent': item.accent }"
      >
        <component :is="item.icon" :size="20" />
        <span>{{ item.shortLabel }}</span>
      </RouterLink>
    </nav>

    <ToastContainer />
    <ConfirmDialog />
    <PwaInstallModal />
    <SyncConflictModal />
  </div>
</template>

<style scoped>
.sync-warn {
  color: #d97706;
}

.sync-ok {
  color: var(--success);
}

.sync-spin {
  animation: sync-spin 1s linear infinite;
}

@keyframes sync-spin {
  to {
    transform: rotate(360deg);
  }
}

.app-shell {
  min-height: 100vh;
  display: flex;
  background-color: var(--bg-page);
}

/* Desktop Sidebar */
.desktop-sidebar {
  width: var(--sidebar-width);
  flex-shrink: 0;
  position: sticky;
  top: 0;
  height: 100vh;
  background-color: var(--bg-surface);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  padding: 1.25rem 0.9rem;
  gap: 1.25rem;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0 0.45rem;
}

.brand-logo {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: linear-gradient(135deg, #2563eb, #7c3aed);
  color: #ffffff;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.brand-logo.sm {
  width: 32px;
  height: 32px;
  border-radius: 8px;
}

.brand-name {
  font-size: 1.15rem;
  font-weight: 800;
  letter-spacing: -0.02em;
  line-height: 1.15;
}

.brand-sub {
  font-size: 0.75rem;
  color: var(--text-muted);
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  flex: 1;
}

.sidebar-link {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.65rem 0.85rem;
  border-radius: var(--radius-md);
  color: var(--text-muted);
  font-size: 0.925rem;
  font-weight: 600;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.sidebar-link:hover {
  background-color: var(--bg-surface-hover);
  color: var(--text-main);
}

.sidebar-link.is-active {
  background-color: color-mix(in srgb, var(--item-accent) 13%, transparent);
  color: var(--item-accent);
}

.sidebar-footer {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
  border-top: 1px solid var(--border-color);
  padding-top: 0.9rem;
}

.sidebar-install-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0.6rem 0.85rem;
  border-radius: var(--radius-md);
  background-color: var(--primary);
  color: #ffffff;
  font-size: 0.875rem;
  font-weight: 600;
}

.theme-toggle-btn {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 0.7rem;
  padding: 0.6rem 0.85rem;
  border-radius: var(--radius-md);
  color: var(--text-muted);
  font-size: 0.9rem;
  font-weight: 600;
}

.theme-toggle-btn:hover {
  background-color: var(--bg-surface-hover);
  color: var(--text-main);
}

/* Main Content */
.main-content {
  flex: 1;
  min-width: 0;
  padding: 1.75rem 2rem 2.5rem;
}

.content-container {
  max-width: 1120px;
  margin: 0 auto;
}

.pwa-banner {
  max-width: 1120px;
  margin: 0 auto 1.25rem;
  padding: 0.75rem 1rem;
  border-radius: var(--radius-md);
  background: var(--primary-light);
  border: 1px solid color-mix(in srgb, var(--primary) 28%, transparent);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  font-size: 0.875rem;
}

.pwa-banner-info {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  color: var(--text-main);
}

.pwa-banner-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

/* Mobile Header & Bottom Nav (hidden on desktop) */
.mobile-header,
.mobile-bottom-nav {
  display: none;
}

@media (max-width: 767px) {
  .desktop-sidebar {
    display: none;
  }

  .app-shell {
    flex-direction: column;
  }

  .mobile-header {
    position: sticky;
    top: 0;
    z-index: 40;
    height: var(--mobile-header-height);
    background-color: var(--bg-surface);
    border-bottom: 1px solid var(--border-color);
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 1rem;
  }

  .mobile-header-left {
    display: flex;
    align-items: center;
    gap: 0.65rem;
  }

  .mobile-header-title {
    font-size: 1.05rem;
    font-weight: 700;
  }

  .mobile-header-actions {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .icon-btn {
    width: 36px;
    height: 36px;
    border-radius: var(--radius-md);
    color: var(--text-muted);
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .icon-btn:hover,
  .icon-btn.is-active {
    background-color: var(--bg-surface-hover);
    color: var(--primary);
  }

  .main-content {
    padding: 1.1rem 1rem calc(var(--mobile-nav-height) + 1.5rem);
  }

  .mobile-bottom-nav {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 40;
    height: var(--mobile-nav-height);
    background-color: var(--bg-surface);
    border-top: 1px solid var(--border-color);
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    padding: 0.25rem 0.2rem;
    padding-bottom: env(safe-area-inset-bottom, 0);
  }

  .bottom-nav-link {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0.2rem;
    font-size: 0.68rem;
    font-weight: 600;
    color: var(--text-muted);
    border-radius: var(--radius-sm);
    padding: 0.25rem 0.1rem;
  }

  .bottom-nav-link.is-active {
    color: var(--item-accent);
  }

  .pwa-banner {
    flex-direction: column;
    align-items: stretch;
  }

  .pwa-banner-actions {
    justify-content: flex-end;
  }
}
</style>
