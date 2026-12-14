import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, ApiError, clearSession, hydrateTokens, login, logout, passwordOk, refreshSession } from './src/api';
import { formatDate, formatDateTime, formatMoney, labelOf, statusColor } from './src/format';
import type { AttendanceRow, Dashboard, Employee, LeaveBalance, LeaveRequest, LeaveType, Me, Page } from './src/types';

type Screen = 'login' | 'invite' | 'change' | 'home' | 'profile' | 'attendance' | 'leave';

function message(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function Pill({ value }: { value: string }) {
  const color = statusColor(value);
  return <Text style={[styles.pill, { backgroundColor: color.bg, color: color.fg }]}>{labelOf(value)}</Text>;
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
        <ActivityIndicator color="#0c6e67" />
        <Text style={styles.muted}>Restoring session…</Text>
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
    body = <HomeScreen me={me} />;
  }

  const tabs: Array<{ id: Screen; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'attendance', label: 'Time' },
    { id: 'leave', label: 'Leave' },
    { id: 'profile', label: 'Profile' },
  ];
  const showTabs = tabs.some((tab) => tab.id === screen);

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <View>
          <Text style={styles.headerKicker}>UNIVERSITY HR</Text>
          <Text style={styles.headerTitle}>{me ? `${me.employee.firstName} ${me.employee.lastName}` : 'EMS'}</Text>
        </View>
        {me && screen !== 'change' ? (
          <Pressable onPress={() => void signOut()}><Text style={styles.headerLink}>Log out</Text></Pressable>
        ) : null}
      </View>
      <View style={styles.body}>{body}</View>
      {showTabs ? (
        <View style={styles.tabs}>
          {tabs.map((tab) => (
            <Pressable key={tab.id} onPress={() => setScreen(tab.id)} style={styles.tab}>
              <Text style={screen === tab.id ? styles.tabOn : styles.tabOff}>{tab.label}</Text>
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
      <Text style={styles.muted}>Accounts are created by an administrator. There is no public registration.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Text style={styles.field}>Work email</Text>
      <TextInput style={styles.input} autoCapitalize="none" keyboardType="email-address" placeholder="name@university.edu" value={email} onChangeText={setEmail} />
      <Text style={styles.field}>Password</Text>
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
      <Pressable onPress={onInvite}><Text style={styles.link}>I have an invitation or reset token</Text></Pressable>
    </ScrollView>
  );
}

function InviteScreen({ onDone }: { onDone: () => void }) {
  const [token, setToken] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Set password</Text>
      <Text style={styles.muted}>Paste the invitation or reset token. It can be used once.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      <TextInput style={[styles.input, styles.tall]} placeholder="Token" value={token} onChangeText={setToken} autoCapitalize="none" multiline />
      <TextInput style={styles.input} secureTextEntry placeholder="New password" value={password} onChangeText={setPassword} />
      <Text style={styles.muted}>8 to 72 characters, with a letter and a number.</Text>
      <Pressable
        style={styles.button}
        disabled={busy}
        onPress={() => {
          if (!passwordOk(password)) {
            setError('Use 8 to 72 characters, including a letter and a number.');
            return;
          }
          setBusy(true);
          setError('');
          api<{ message: string }>('/api/v1/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ token: token.trim(), newPassword: password }),
          })
            .then((result) => setNotice(result.message))
            .catch((err: unknown) => setError(message(err)))
            .finally(() => setBusy(false));
        }}
      >
        <Text style={styles.buttonText}>{busy ? 'Saving…' : 'Save password'}</Text>
      </Pressable>
      <Pressable onPress={onDone}><Text style={styles.link}>Back to sign in</Text></Pressable>
    </ScrollView>
  );
}

function ChangeScreen({ forced, onDone, onCancel }: { forced: boolean; onDone: () => void; onCancel?: () => void }) {
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNext] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>{forced ? 'Choose a new password' : 'Change password'}</Text>
      <Text style={styles.muted}>{forced ? 'The rest of the app stays locked until this is done.' : 'This signs you out on every device.'}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <TextInput style={styles.input} secureTextEntry placeholder="Current password" value={currentPassword} onChangeText={setCurrent} />
      <TextInput style={styles.input} secureTextEntry placeholder="New password" value={newPassword} onChangeText={setNext} />
      <Pressable
        style={styles.button}
        disabled={busy}
        onPress={() => {
          if (!passwordOk(newPassword)) {
            setError('Use 8 to 72 characters, including a letter and a number.');
            return;
          }
          setBusy(true);
          setError('');
          api('/api/v1/auth/change-password', {
            method: 'POST',
            body: JSON.stringify({ currentPassword, newPassword }),
          })
            .then(() => onDone())
            .catch((err: unknown) => setError(err instanceof ApiError ? err.message : message(err)))
            .finally(() => setBusy(false));
        }}
      >
        <Text style={styles.buttonText}>{busy ? 'Updating…' : 'Update password'}</Text>
      </Pressable>
      {onCancel ? <Pressable onPress={onCancel}><Text style={styles.link}>Cancel</Text></Pressable> : null}
    </ScrollView>
  );
}

function HomeScreen({ me }: { me: Me | null }) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Dashboard>('/api/v1/dashboard/summary').then(setData).catch((err: unknown) => setError(message(err)));
  }, []);

  const status = data?.own.attendanceStatus;

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Today</Text>
      <Text style={styles.muted}>{me ? labelOf(me.user.role) : 'Your workforce summary'}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {!data && !error ? <ActivityIndicator color="#0c6e67" /> : null}
      {data ? (
        <View style={styles.card}>
          <Text style={styles.kicker}>{formatDate(data.own.date)}</Text>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>{status ? labelOf(status) : (data.own.checkedIn ? 'Checked in' : 'Not checked in')}</Text>
            {status ? <Pill value={status} /> : null}
          </View>
          <Text style={styles.muted}>Checked out: {data.own.checkedOut ? 'Yes' : 'No'}</Text>
          <Text style={styles.muted}>Pending leave requests: {data.own.pendingLeaveRequests}</Text>
        </View>
      ) : null}
      {data?.organization ? (
        <View style={styles.kpiGrid}>
          <Kpi label="Active staff" value={data.organization.activeEmployees} />
          <Kpi label="Checked in" value={data.organization.checkedInToday} />
          <Kpi label="On leave" value={data.organization.onLeaveToday} />
          <Kpi label="Leave queue" value={data.organization.pendingLeaveRequests} />
        </View>
      ) : null}
      {data && data.own.leaveBalances.length === 0 ? <Text style={styles.muted}>No leave balances were returned.</Text> : null}
      {data?.own.leaveBalances.map((balance) => (
        <View key={balance.leaveTypeId} style={styles.card}>
          <Text style={styles.cardTitle}>{balance.leaveTypeName}</Text>
          <Text style={styles.big}>{balance.remainingDays}</Text>
          <Text style={styles.muted}>{balance.usedDays} used of {balance.allocatedDays} days</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function Kpi({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.kpi}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.big}>{value}</Text>
    </View>
  );
}

function ProfileScreen({ onPassword }: { onPassword: () => void }) {
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [phone, setPhone] = useState('');
  const [personalEmail, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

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
      {!employee && !error ? <ActivityIndicator color="#0c6e67" /> : null}
      {employee ? (
        <View style={styles.card}>
          <Text style={styles.kicker}>{employee.employeeNumber}</Text>
          <Text style={styles.cardTitle}>{employee.firstName} {employee.lastName}</Text>
          <Text>{employee.department.name}</Text>
          <Text style={styles.muted}>{employee.position.title}</Text>
          <View style={{ marginTop: 8 }}><Pill value={employee.employmentStatus} /></View>
          <Text style={styles.muted}>Hired {formatDate(employee.hireDate)}</Text>
          <Text style={styles.muted}>Salary {formatMoney(employee.salary)}</Text>
        </View>
      ) : null}
      <Text style={styles.field}>Phone</Text>
      <TextInput style={styles.input} placeholder="Phone" value={phone} onChangeText={setPhone} />
      <Text style={styles.field}>Personal email</Text>
      <TextInput style={styles.input} placeholder="Personal email" autoCapitalize="none" value={personalEmail} onChangeText={setEmail} />
      <Text style={styles.field}>Address</Text>
      <TextInput style={styles.input} placeholder="Address" value={address} onChangeText={setAddress} />
      <Pressable
        style={styles.button}
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setError('');
          api<Employee>('/api/v1/employees/me', {
            method: 'PATCH',
            body: JSON.stringify({ phone: phone.trim() || null, personalEmail: personalEmail.trim() || null, address: address.trim() || null }),
          })
            .then((row) => {
              setEmployee(row);
              setNotice('Contact details saved.');
            })
            .catch((err: unknown) => setError(message(err)))
            .finally(() => setBusy(false));
        }}
      >
        <Text style={styles.buttonText}>{busy ? 'Saving…' : 'Save contact details'}</Text>
      </Pressable>
      <Pressable onPress={onPassword}><Text style={styles.link}>Change password</Text></Pressable>
    </ScrollView>
  );
}

function AttendanceScreen() {
  const [rows, setRows] = useState<AttendanceRow[] | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<'in' | 'out' | null>(null);

  function load() {
    api<Page<AttendanceRow>>('/api/v1/attendance/me?page=1&limit=30')
      .then((page) => setRows(page.items))
      .catch((err: unknown) => setError(message(err)));
  }

  useEffect(() => { load(); }, []);

  function act(path: string, kind: 'in' | 'out') {
    setError('');
    setNotice('');
    setBusy(kind);
    api(path, { method: 'POST' })
      .then(() => {
        setNotice(kind === 'in' ? 'Checked in. Late or present is decided by the server.' : 'Checked out.');
        load();
      })
      .catch((err: unknown) => setError(message(err)))
      .finally(() => setBusy(null));
  }

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Attendance</Text>
      <Text style={styles.muted}>One check-in per day. Approved leave blocks check-in.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      <Pressable style={styles.checkIn} disabled={busy !== null} onPress={() => act('/api/v1/attendance/check-in', 'in')}>
        <Text style={styles.checkInText}>{busy === 'in' ? 'Checking in…' : 'Check in'}</Text>
      </Pressable>
      <Pressable style={styles.checkOut} disabled={busy !== null} onPress={() => act('/api/v1/attendance/check-out', 'out')}>
        <Text style={styles.checkOutText}>{busy === 'out' ? 'Checking out…' : 'Check out'}</Text>
      </Pressable>
      <Text style={styles.h2}>History</Text>
      {rows === null && !error ? <ActivityIndicator color="#0c6e67" /> : null}
      {rows?.length === 0 ? <Text style={styles.muted}>No attendance yet.</Text> : null}
      {rows?.map((row) => (
        <View key={row.id} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>{formatDate(row.attendanceDate)}</Text>
            <Pill value={row.status} />
          </View>
          <Text style={styles.muted}>In {formatDateTime(row.checkInAt)}</Text>
          <Text style={styles.muted}>Out {formatDateTime(row.checkOutAt)}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

function LeaveScreen() {
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [rows, setRows] = useState<LeaveRequest[] | null>(null);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStart] = useState('');
  const [endDate, setEnd] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  function load() {
    api<LeaveBalance[]>('/api/v1/leave-balances/me').then(setBalances).catch((err: unknown) => setError(message(err)));
    api<LeaveType[]>('/api/v1/leave-types').then((list) => {
      setTypes(list);
      setLeaveTypeId((current) => current || (list[0] ? String(list[0].id) : ''));
    }).catch((err: unknown) => setError(message(err)));
    api<Page<LeaveRequest>>('/api/v1/leave-requests/me?page=1&limit=30')
      .then((page) => setRows(page.items))
      .catch((err: unknown) => setError(message(err)));
  }

  useEffect(() => { load(); }, []);

  return (
    <ScrollView contentContainerStyle={styles.pad}>
      <Text style={styles.h1}>Leave</Text>
      <Text style={styles.muted}>Weekends count. 1 May through 3 May is 3 days.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {notice ? <Text style={styles.ok}>{notice}</Text> : null}
      {balances.length === 0 ? <Text style={styles.muted}>No balances returned yet.</Text> : null}
      {balances.map((balance) => (
        <View key={balance.leaveTypeId} style={styles.card}>
          <Text style={styles.cardTitle}>{balance.leaveTypeName}</Text>
          <Text style={styles.big}>{balance.remainingDays} left</Text>
          <Text style={styles.muted}>{balance.usedDays} used of {balance.allocatedDays}</Text>
        </View>
      ))}
      <Text style={styles.h2}>Apply</Text>
      {types.length === 0 ? <Text style={styles.muted}>Leave types will appear when the API returns them.</Text> : null}
      <View style={styles.chips}>
        {types.map((type) => {
          const on = leaveTypeId === String(type.id);
          return (
            <Pressable key={type.id} onPress={() => setLeaveTypeId(String(type.id))} style={on ? styles.chipOn : styles.chip}>
              <Text style={on ? styles.chipOnText : styles.chipText}>{type.name}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput style={styles.input} placeholder="Start YYYY-MM-DD" value={startDate} onChangeText={setStart} autoCapitalize="none" />
      <TextInput style={styles.input} placeholder="End YYYY-MM-DD" value={endDate} onChangeText={setEnd} autoCapitalize="none" />
      <TextInput style={[styles.input, styles.tall]} placeholder="Reason" value={reason} onChangeText={setReason} multiline />
      <Pressable
        style={styles.button}
        disabled={busy}
        onPress={() => {
          setError('');
          if (!leaveTypeId) {
            setError('Choose a leave type.');
            return;
          }
          if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) {
            setError('Use YYYY-MM-DD dates, with the end on or after the start.');
            return;
          }
          if (!reason.trim()) {
            setError('A reason is required.');
            return;
          }
          setBusy(true);
          api('/api/v1/leave-requests', {
            method: 'POST',
            body: JSON.stringify({ leaveTypeId: Number(leaveTypeId), startDate, endDate, reason: reason.trim() }),
          })
            .then(() => {
              setNotice('Request submitted.');
              setReason('');
              load();
            })
            .catch((err: unknown) => setError(message(err)))
            .finally(() => setBusy(false));
        }}
      >
        <Text style={styles.buttonText}>{busy ? 'Submitting…' : 'Submit request'}</Text>
      </Pressable>
      <Text style={styles.h2}>Your requests</Text>
      {rows === null && !error ? <ActivityIndicator color="#0c6e67" /> : null}
      {rows?.length === 0 ? <Text style={styles.muted}>No requests yet.</Text> : null}
      {rows?.map((row) => (
        <View key={row.id} style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardTitle}>{row.leaveTypeName}</Text>
            <Pill value={row.status} />
          </View>
          <Text>{formatDate(row.startDate)} – {formatDate(row.endDate)}</Text>
          <Text style={styles.muted}>{row.daysCount} days · {row.reason}</Text>
          {row.reviewerComment ? <Text style={styles.muted}>{row.reviewerComment}</Text> : null}
          {row.status === 'pending' ? (
            <Pressable
              onPress={() => {
                api(`/api/v1/leave-requests/${row.id}/cancel`, { method: 'POST', body: JSON.stringify({}) })
                  .then(() => {
                    setNotice('Request cancelled.');
                    load();
                  })
                  .catch((err: unknown) => setError(message(err)));
              }}
            >
              <Text style={styles.link}>Cancel request</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f4f6f8' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#f4f6f8' },
  header: { backgroundColor: '#0e1c2f', paddingTop: 54, paddingBottom: 16, paddingHorizontal: 18, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  headerKicker: { color: '#9eb0c6', fontSize: 11, letterSpacing: 1.2, fontWeight: '700' },
  headerTitle: { color: 'white', fontSize: 20, fontWeight: '700' },
  headerLink: { color: '#d7e2ee', fontWeight: '600', paddingBottom: 2 },
  body: { flex: 1 },
  pad: { padding: 16, gap: 10, paddingBottom: 28 },
  h1: { fontSize: 28, fontWeight: '700', color: '#142033' },
  h2: { fontSize: 18, fontWeight: '700', marginTop: 8, color: '#142033' },
  muted: { color: '#5c6b7e' },
  field: { fontWeight: '700', color: '#142033', marginTop: 4 },
  error: { backgroundColor: '#fdecec', color: '#7f1d1d', padding: 12, borderRadius: 10, overflow: 'hidden' },
  ok: { backgroundColor: '#e7f6ef', color: '#14532d', padding: 12, borderRadius: 10, overflow: 'hidden' },
  input: { backgroundColor: 'white', borderWidth: 1, borderColor: '#cfd8e3', borderRadius: 10, padding: 12 },
  tall: { minHeight: 72, textAlignVertical: 'top' },
  button: { backgroundColor: '#0c6e67', borderRadius: 12, padding: 14, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: '700', fontSize: 16 },
  link: { color: '#0c6e67', paddingVertical: 8, fontWeight: '700' },
  card: { backgroundColor: 'white', borderRadius: 14, padding: 14, gap: 4, borderWidth: 1, borderColor: '#e3e8ef' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#142033' },
  kicker: { color: '#b8872d', fontSize: 12, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase' },
  big: { fontSize: 28, fontWeight: '700', color: '#142033' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpi: { backgroundColor: 'white', borderRadius: 14, padding: 12, width: '48%', borderWidth: 1, borderColor: '#e3e8ef' },
  pill: { overflow: 'hidden', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, fontSize: 12, fontWeight: '700' },
  checkIn: { backgroundColor: '#0c6e67', borderRadius: 16, minHeight: 72, alignItems: 'center', justifyContent: 'center' },
  checkInText: { color: 'white', fontSize: 22, fontWeight: '700' },
  checkOut: { backgroundColor: '#e8eef4', borderRadius: 16, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  checkOutText: { color: '#142033', fontSize: 18, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: '#cfd8e3', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: 'white' },
  chipOn: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#0c6e67' },
  chipText: { color: '#142033', fontWeight: '600' },
  chipOnText: { color: 'white', fontWeight: '700' },
  tabs: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#e3e8ef', backgroundColor: 'white', paddingBottom: 8 },
  tab: { flex: 1, paddingVertical: 14, alignItems: 'center' },
  tabOn: { color: '#0c6e67', fontWeight: '700' },
  tabOff: { color: '#5c6b7e', fontWeight: '600' },
});
