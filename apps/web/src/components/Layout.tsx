import { AppShell, Group, Text, Avatar, Menu, Button, Divider, Box, Center, Loader, UnstyledButton, SegmentedControl } from '@mantine/core';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { IconHome, IconArrowsLeftRight, IconTrendingUp, IconLogout, IconShield, IconHeart, IconUser, IconBook } from '@tabler/icons-react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '../store/auth';
import i18n from '../i18n';
import { Suspense, type ReactElement } from 'react';

const LANG_KEY = 'barrier-lab-lang';
export const BOTTOM_NAV_HEIGHT = 64;

export type NavItem =
  | { label: string; path: string; href?: never; icon: ReactElement; color?: string }
  | { label: string; path?: never; href: string; icon: ReactElement; color: string };

export function externalLinkProps(item: NavItem) {
  if (!item.href) return {};
  return { component: 'a' as const, href: item.href, target: '_blank', rel: 'noopener noreferrer' };
}

export function LangSwitch() {
  const { i18n: i18nHook } = useTranslation();
  const current = i18nHook.language.startsWith('uk') ? 'uk' : 'en';
  return (
    <SegmentedControl
      size="xs"
      value={current}
      onChange={(v) => {
        i18n.changeLanguage(v);
        localStorage.setItem(LANG_KEY, v);
      }}
      data={[
        { value: 'en', label: 'EN' },
        { value: 'uk', label: 'УК' },
      ]}
    />
  );
}

function UserMenu() {
  const { t } = useTranslation();
  const { user, signOut } = useAuthStore();
  const navigate = useNavigate();
  return (
    <Menu>
      <Menu.Target>
        <Avatar src={null} radius="xl" size="sm" style={{ cursor: 'pointer' }}>
          {user?.name?.[0]?.toUpperCase() ?? '?'}
        </Avatar>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{user?.email}</Menu.Label>
        <Menu.Item leftSection={<IconUser size={14} />} onClick={() => navigate('/profile')}>{t('nav.profile')}</Menu.Item>
        <Menu.Item
          leftSection={<IconLogout size={14} />}
          onClick={async () => { await signOut(); navigate('/login'); }}
        >
          {t('nav.signOut')}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

/** Phone navigation: tabs in the thumb zone instead of a burger menu. */
function BottomNav({ pathname, onNav }: { pathname: string; onNav: (path: string) => void }) {
  const { t } = useTranslation();
  const tabs = [
    { path: '/',        label: t('nav.runs'),    icon: <IconHome size={22} /> },
    { path: '/trends',  label: t('nav.trends'),  icon: <IconTrendingUp size={22} /> },
    { path: '/compare', label: t('nav.compare'), icon: <IconArrowsLeftRight size={22} /> },
    { path: '/profile', label: t('nav.profile'), icon: <IconUser size={22} /> },
  ];
  return (
    <Box hiddenFrom='sm' component='nav' style={{
      position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 150,
      background: 'var(--mantine-color-body)', borderTop: '1px solid var(--mantine-color-default-border)',
      paddingBottom: 'env(safe-area-inset-bottom)',
    }}>
      <Group grow gap={0} h={BOTTOM_NAV_HEIGHT}>
        {tabs.map(tab => {
          const active = tab.path === '/' ? pathname === '/' : pathname.startsWith(tab.path);
          return (
            <UnstyledButton key={tab.path} onClick={() => onNav(tab.path)} h='100%'
              aria-current={active ? 'page' : undefined}
              style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2,
                color: active ? 'var(--mantine-color-blue-6)' : 'var(--mantine-color-dimmed)',
                fontSize: 12, fontWeight: active ? 600 : 400,
              }}>
              {tab.icon}
              {tab.label}
            </UnstyledButton>
          );
        })}
      </Group>
    </Box>
  );
}

export function Layout() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const user = useAuthStore(s => s.user);
  const isAdmin = user?.role === 'admin';
  // The marking screen has its own bottom action bar
  const showBottomNav = !pathname.startsWith('/annotate/');

  const navItems: NavItem[] = [
    { label: t('nav.runs'),    path: '/',        icon: <IconHome size={18} /> },
    { label: t('nav.trends'),  path: '/trends',  icon: <IconTrendingUp size={18} /> },
    { label: t('nav.compare'), path: '/compare', icon: <IconArrowsLeftRight size={18} /> },
    { label: t('nav.methods'), path: '/methods', icon: <IconBook size={18} /> },
    ...(isAdmin ? [{ label: t('nav.admin'), path: '/admin', icon: <IconShield size={18} /> } as NavItem] : []),
    { label: t('nav.donate'), href: 'https://send.monobank.ua/chaZmHXiy', icon: <IconHeart size={18} />, color: 'pink' },
  ];

  return (
      <AppShell header={{ height: 56 }} padding={{ base: 'sm', sm: 'md' }}>
          <AppShell.Header>
              <Group
                  h='100%'
                  px={{ base: 'sm', sm: 'md' }}
                  justify='space-between'
              >
                  <Text
                      fw={700}
                      size='lg'
                      c='blue'
                      style={{ cursor: 'pointer' }}
                      onClick={() => navigate('/')}
                  >
                      BarrierLab
                  </Text>

                  {/* Desktop nav */}
                  <Group gap='xs' visibleFrom='sm'>
                      {navItems.map((item) => (
                          <Button
                              key={item.path ?? item.href}
                              {...externalLinkProps(item)}
                              variant={item.href ? 'light' : pathname === item.path ? 'light' : 'subtle'}
                              color={item.color}
                              size='sm'
                              leftSection={item.icon}
                              onClick={item.path ? () => navigate(item.path!) : undefined}
                          >
                              {item.label}
                          </Button>
                      ))}
                      <Divider orientation='vertical' />
                      <LangSwitch />
                      <UserMenu />
                  </Group>
              </Group>
          </AppShell.Header>

          <AppShell.Main>
              <Suspense fallback={<Center p='xl'><Loader /></Center>}>
                  <Outlet />
              </Suspense>
              {showBottomNav && <Box hiddenFrom='sm' h={BOTTOM_NAV_HEIGHT + 16} />}
          </AppShell.Main>

          {showBottomNav && <BottomNav pathname={pathname} onNav={navigate} />}
      </AppShell>
  );
}
