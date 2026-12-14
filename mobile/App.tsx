import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, ApiError, clearSession, hydrateTokens, login, logout, passwordOk, refreshSession } from './src/api';
import type { AttendanceRow, Dashboard, Employee, LeaveBalance, LeaveRequest, LeaveType, Me, Page } from './src/types';

type Screen = 'login' | 'invite' | 'change' | 'home' | 'profile' | 'attendance' | 'leave';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

export function App() {
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>('login');
  const [me, setMe] = useState<Me | null>(null);

  async function openProfile(profile: Me) {
    setMe(profile);
    setScreen(profile.user.mustChangePassword ? 'change' : 'home');
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const hasRefresh = await hydrateTokens();
      if (!hasRefresh) return;
      const ok = await refreshSession();
      if (!ok || cancelled) return;
      const profile = await api<Me>('/api/v1/auth/me');
      if (!cancelled) await openProfile(profile);
    })()
      .catch(async () => {
        await clearSession();
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function signOut() {
    await logout();
    setMe(null);
    setScreen('login');
  }

  if (!ready) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#0f6e6a" />
        <StatusBar style="dark" />
      </View>
    );
  }

  let body: ReactNode;
  if (screen === 'login') {
    body = (
      <LoginScreen
        onInvite={() => setScreen('invite')}
        onSuccess={async (mustChange) => {
          const profile = await api<Me>('/api/v1/auth/me');
          if (mustChange || profile.user.mustChangePassword) await openProfile({ ...profile, user: { ...profile.user, mustChangePassword: true } });
          else await openProfile(profile);
        }}
      />
    );
  } else if (screen === 'invite') {
    body = <InviteScreen onDone={() => setScreen('login')} />;
  } else if (screen === 'change') {
    body = <ChangeScreen forced={Boolean(me?.user.mustChangePassword)} onDone={() => void signOut()} onCancel={me?.user.mustChangePassword ? undefined : () => setScreen('profile')} />;
  } else if (screen === 'profile') {
    body = <ProfileScreen onPassword={() => setScreen('change')} />;
  } else if (screen === 'attendance') {
    body = <AttendanceScreen />;
  } else if (screen === 'leave') {
    body = <LeaveScreen />;
  } else {
    body = <HomeScreen me={me} onNavigate={setScreen} />;
  }

  const tabs: Screen[] = ['home', 'attendance', 'leave', 'profile'];
  const showTabs = tabs.includes(screen);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>EMS</Text>
        {me && screen !== 'change' ? (
          <Pressable onPress={() => void signOut()}><Text style={styles.headerLink}>Log out</Text></Pressable>
        ) : null}
      </View>
      <View style={styles.body}>{body}</View>
      {showTabs ? (
        <View style={styles.tabs}>
          {tabs.map((tab) => (
            <Pressable key={tab} onPress={() => setScreen(tab)} style={styles.tab}>
              <Text style={screen === tab ? styles.tabOn : styles.tabOff}>{tab}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function LoginScreen({ onSuccess, onInvite }: { onSuccess: (mustChange: boolean) => Promise<void>; onInvite: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Sign in</Text>
      <Text style={styles.muted}>Employee accounts are created by an administrator.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TextInput style={styles.input} autoCapitalize="none" keyboardType="email-address" placeholder="Email" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} secureTextEntry placeholder="Password" value={password} onChangeText={setPassword} />
      <Pressable
        style={styles.button}
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setError('');
          login(email.trim(), password)
            .then((result) => onSuccess(result.mustChangePassword))
            .catch((err: unknown) => setError(message(err)))
            .finally(() => setBusy(false));
        }}
      >
        <Text style={styles.buttonText}>{busy ? 'Signing in…' : 'Sign in'}</Text>
      </Pressable>
      <Pressable onPress={onInvite}><Text style={styles.link}>I have an invitation token</Text></Pressable>
    </ScrollView>
  );
}

function InviteScreen({ onDone }: { onDone: () => void }) {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Set password</Text>
      <Text style={styles.muted}>Paste the invitation or reset token. It can be used once.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      <TextInput style={styles.input} placeholder="Token" value={token} onChangeText={setToken} autoCapitalize="none" />
      <TextInput style={styles.input} secureTextEntry placeholder="New password" value={password} onChangeText={setPassword} />
      <Pressable
        style={styles.button}
        onPress={() => {
          if (!passwordOk(password)) {
            setError('Use 8 to 72 characters, including a letter and a number.');
            return;
          }
          setError('');
          api<{ message: string }>('/api/v1/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ token: token.trim(), newPassword: password }),
          })
            .then((result) => setNotice(result.message))
            .catch((err: unknown) => setError(message(err)));
        }}
      >
        <Text style={styles.buttonText}>Save password</Text>
      </Pressable>
      <Pressable onPress={onDone}><Text style={styles.link}>Back to sign in</Text></Pressable>
    </ScrollView>
  );
}

function ChangeScreen({ forced, onDone, onCancel }: { forced: boolean; onDone: () => void; onCancel?: () => void }) {
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNext] = useState('');
  const [error, setError] = useState('');

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>{forced ? 'Choose a new password' : 'Change password'}</Text>
      <Text style={styles.muted}>{forced ? 'The rest of the app stays locked until this is done.' : 'This signs you out on every device.'}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TextInput style={styles.input} secureTextEntry placeholder="Current password" value={currentPassword} onChangeText={setCurrent} />
      <TextInput style={styles.input} secureTextEntry placeholder="New password" value={newPassword} onChangeText={setNext} />
      <Pressable
        style={styles.button}
        onPress={() => {
          if (!passwordOk(newPassword)) {
            setError('Use 8 to 72 characters, including a letter and a number.');
            return;
          }
          setError('');
          api('/api/v1/auth/change-password', {
            method: 'POST',
            body: JSON.stringify({ currentPassword, newPassword }),
          })
            .then(() => onDone())
            .catch((err: unknown) => setError(err instanceof ApiError ? err.message : message(err)));
        }}
      >
        <Text style={styles.buttonText}>Update password</Text>
      </Pressable>
      {onCancel ? <Pressable onPress={onCancel}><Text style={styles.link}>Cancel</Text></Pressable> : null}
    </ScrollView>
  );
}

function HomeScreen({ me, onNavigate }: { me: Me | null; onNavigate: (screen: Screen) => void }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Dashboard>('/api/v1/dashboard/summary').then(setData).catch((err: unknown) => setError(message(err)));
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Hello{me ? `, ${me.employee.firstName}` : ''}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!data && !error ? <ActivityIndicator color="#0f6e6a" /> : null}
      {data ? (
        <View style={styles.card}>
          <Text>Date: {data.own.date}</Text>
          <Text>Status: {data.own.attendanceStatus ?? (data.own.checkedIn ? 'checked in' : 'not checked in')}</Text>
          <Text>Checked out: {data.own.checkedOut ? 'yes' : 'no'}</Text>
          <Text>Pending leave: {data.own.pendingLeaveRequests}</Text>
        </View>
      ) : null}
      <Pressable style={styles.button} onPress={() => onNavigate('attendance')}><Text style={styles.buttonText}>Attendance</Text></Pressable>
      <Pressable style={styles.button} onPress={() => onNavigate('leave')}><Text style={styles.buttonText}>Leave</Text></Pressable>
    </ScrollView>
  );
}

function ProfileScreen({ onPassword }: { onPassword: () => void }) {
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [phone, setPhone] = useState('');
  const [personalEmail, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api<Employee>('/api/v1/employees/me').then((row) => {
      setEmployee(row);
      setPhone(row.phone ?? '');
      setEmail(row.personalEmail ?? '');
      setAddress(row.address ?? '');
    }).catch((err: unknown) => setError(message(err)));
  }, []);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Profile</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      {employee ? (
        <View style={styles.card}>
          <Text>{employee.employeeNumber}</Text>
          <Text>{employee.firstName} {employee.lastName}</Text>
          <Text>{employee.department.name} · {employee.position.title}</Text>
          <Text>Salary: {employee.salary ?? '—'}</Text>
        </View>
      ) : null}
      <TextInput style={styles.input} placeholder="Phone" value={phone} onChangeText={setPhone} />
      <TextInput style={styles.input} placeholder="Personal email" autoCapitalize="none" value={personalEmail} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Address" value={address} onChangeText={setAddress} />
      <Pressable
        style={styles.button}
        onPress={() => {
          setError('');
          api<Employee>('/api/v1/employees/me', {
            method: 'PATCH',
            body: JSON.stringify({ phone: phone.trim() || null, personalEmail: personalEmail.trim() || null, address: address.trim() || null }),
          })
            .then((row) => {
              setEmployee(row);
              setNotice('Saved.');
            })
            .catch((err: unknown) => setError(message(err)));
        }}
      >
        <Text style={styles.buttonText}>Save</Text>
      </Pressable>
      <Pressable onPress={onPassword}><Text style={styles.link}>Change password</Text></Pressable>
    </ScrollView>
  );
}

function AttendanceScreen() {
  const [rows, setRows] = useState<AttendanceRow[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function load() {
    api<Page<AttendanceRow>>('/api/v1/attendance/me?page=1&limit=30')
      .then((page) => setRows(page.items))
      .catch((err: unknown) => setError(message(err)));
  }

  useEffect(() => { load(); }, []);

  function act(path: string) {
    setError('');
    setNotice('');
    api(path, { method: 'POST' })
      .then(() => {
        setNotice('Updated.');
        load();
      })
      .catch((err: unknown) => setError(message(err)));
  }

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Attendance</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      <View style={styles.row}>
        <Pressable style={styles.button} onPress={() => act('/api/v1/attendance/check-in')}><Text style={styles.buttonText}>Check in</Text></Pressable>
        <Pressable style={[styles.button, styles.secondary]} onPress={() => act('/api/v1/attendance/check-out')}><Text style={styles.secondaryText}>Check out</Text></Pressable>
      </View>
      {rows.length === 0 ? <Text style={styles.muted}>No attendance yet.</Text> : null}
      {rows.map((row) => (
        <View key={row.id} style={styles.card}>
          <Text>{row.attendanceDate} · {row.status}</Text>
          <Text style={styles.muted}>In {row.checkInAt ?? '—'} · Out {row.checkOutAt ?? '—'}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function LeaveScreen() {
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [rows, setRows] = useState<LeaveRequest[]>([]);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStart] = useState('');
  const [endDate, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function load() {
    api<LeaveBalance[]>('/api/v1/leave-balances/me').then(setBalances).catch((err: unknown) => setError(message(err)));
    api<LeaveType[]>('/api/v1/leave-types').then((list) => {
      setTypes(list);
      setLeaveTypeId((current) => current || (list[0] ? String(list[0].id) : ''));
    }).catch((err: unknown) => setError(message(err)));
    api<Page<LeaveRequest>>('/api/v1/leave-requests/me?page=1&limit=30').then((page) => setRows(page.items)).catch((err: unknown) => setError(message(err)));
  }

  useEffect(() => { load(); }, []);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Leave</Text>
      <Text style={styles.muted}>Weekends count. Example: 1 May through 3 May is 3 days.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      {balances.length === 0 ? <Text style={styles.muted}>Balances appear after the first lookup.</Text> : null}
      {balances.map((balance) => (
        <View key={balance.leaveTypeId} style={styles.card}>
          <Text>{balance.leaveTypeName}</Text>
          <Text>{balance.remainingDays} left · {balance.usedDays} used of {balance.allocatedDays}</Text>
        </View>
      ))}
      <Text style={styles.h2}>Apply</Text>
      <TextInput style={styles.input} placeholder="Leave type id" keyboardType="number-pad" value={leaveTypeId} onChangeText={setLeaveTypeId} />
      <Text style={styles.muted}>{types.map((type) => `${type.id} ${type.name}`).join(' · ')}</Text>
      <TextInput style={styles.input} placeholder="Start YYYY-MM-DD" value={startDate} onChangeText={setStart} autoCapitalize="none" />
      <TextInput style={styles.input} placeholder="End YYYY-MM-DD" value={endDate} onChangeText={setEnd} autoCapitalize="none" />
      <TextInput style={styles.input} placeholder="Reason" value={reason} onChangeText={setReason} />
      <Pressable
        style={styles.button}
        onPress={() => {
          setError('');
          if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) {
            setError('Use YYYY-MM-DD dates, with the end on or after the start.');
            return;
          }
          api('/api/v1/leave-requests', {
            method: 'POST',
            body: JSON.stringify({ leaveTypeId: Number(leaveTypeId), startDate, endDate, reason: reason.trim() }),
          })
            .then(() => {
              setNotice('Request submitted.');
              setReason('');
              load();
            })
            .catch((err: unknown) => setError(message(err)));
        }}
      >
        <Text style={styles.buttonText}>Submit request</Text>
      </Pressable>
      <Text style={styles.h2}>History</Text>
      {rows.length === 0 ? <Text style={styles.muted}>No requests yet.</Text> : null}
      {rows.map((row) => (
        <View key={row.id} style={styles.card}>
          <Text>{row.leaveTypeName} · {row.status}</Text>
          <Text>{row.startDate} → {row.endDate} ({row.daysCount} days)</Text>
          <Text style={styles.muted}>{row.reason}</Text>
          {row.status === 'pending' ? (
            <Pressable
              onPress={() => {
                api(`/api/v1/leave-requests/${row.id}/cancel`, { method: 'POST', body: JSON.stringify({}) })
                  .then(() => load())
                  .catch((err: unknown) => setError(message(err)));
              }}
            >
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#eef2f6' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { backgroundColor: '#10233f', paddingTop: 52, paddingBottom: 14, paddingHorizontal: 16, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerTitle: { color: 'white', fontSize: 20, fontWeight: '700' },
  headerLink: { color: '#d5deea' },
  body: { flex: 1 },
  pad: { padding: 16, gap: 10 },
  h1: { fontSize: 24, fontWeight: '700', color: '#1c2430' },
  h2: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  muted: { color: '#5d6b7c' },
  error: { backgroundColor: '#fdecec', color: '#7f1d1d', padding: 10, borderRadius: 8 },
  ok: { backgroundColor: '#e7f6ef', color: '#14532d', padding: 10, borderRadius: 8 },
  input: { backgroundColor: 'white', borderWidth: 1, borderColor: '#c9d4e0', borderRadius: 8, padding: 10 },
  button: { backgroundColor: '#0f6e6a', borderRadius: 8, padding: 12, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: '700' },
  secondary: { backgroundColor: '#e6edf4' },
  secondaryText: { color: '#1c2430', fontWeight: '700' },
  link: { color: '#0f6e6a', paddingVertical: 6 },
  card: { backgroundColor: 'white', borderRadius: 12, padding: 12, gap: 4 },
  row: { flexDirection: 'row', gap: 8 },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#d9e1ea', backgroundColor: 'white' },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabOn: { color: '#0f6e6a', fontWeight: '700', textTransform: 'capitalize' },
  tabOff: { color: '#5d6b7c', textTransform: 'capitalize' },
});
