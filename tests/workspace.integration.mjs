import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';

const base = process.env.XAVINEX_TEST_URL || 'http://127.0.0.1:3000';
const origin = new URL(base).origin;
const prefix = 'verify-' + randomUUID().slice(0, 12);
const password = randomUUID();
const accounts = [prefix + '-a', prefix + '-b'];
const rateWindows = new Set([Math.floor(Date.now() / 900000)]);
const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
const db = client.db('xavinex_project_planner');
const collection = (name) => db.collection('planner_' + name);
const id = () => randomUUID();
const stageNames = ['locked', 'designing', 'development', 'qa', 'maintenance', 'completed'];

async function call(path, { status = 200, method = 'GET', body, cookie, headers = {} } = {}) {
  const response = await fetch(base + path, {
    method, redirect: 'manual', signal: AbortSignal.timeout(60000),
    headers: { origin, ...(body !== undefined && { 'content-type': 'application/json' }), ...(cookie && { cookie }), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const raw = await response.text();
  const data = raw && response.headers.get('content-type')?.includes('application/json') ? JSON.parse(raw) : undefined;
  const allowed = Array.isArray(status) ? status : [status];
  assert.ok(allowed.includes(response.status), `${method} ${path} returned ${response.status}. ${data?.error ?? ''}`);
  return { response, data };
}

async function login(username, remember = false) {
  const { response } = await call('/api/auth/login', { status: 204, method: 'POST', body: { username, password, remember } });
  const value = response.headers.get('set-cookie');
  assert.ok(value?.includes('HttpOnly'));
  assert.ok(value?.includes('SameSite=lax'));
  assert.equal(value?.includes('Max-Age=2592000'), remember);
  return value.split(';')[0];
}

const collections = ['sessions', 'projects', 'employees', 'assignments', 'maintenanceRecords', 'compensation',
  'payrollPeriods', 'payments', 'loans', 'agreements', 'outsourcedPayables', 'payrollAudit', 'activityHistory'];

try {
  await call('/', { status: 307 });
  await call('/api/workspace', { status: 401 });
  await call('/api/auth/signup', { method: 'POST', body: {}, headers: { origin: 'https://invalid.example' }, status: 403 });
  for (const username of accounts) {
    await call('/api/auth/signup', { status: 201, method: 'POST', body: { name: 'Temporary verification', username, password, confirmPassword: password } });
  }
  await call('/api/auth/signup', { status: 409, method: 'POST', body: { name: 'Temporary verification', username: accounts[0].toUpperCase(), password, confirmPassword: password } });
  const user = await collection('users').findOne({ username: accounts[0] });
  assert.match(user.passwordHash, /^[a-f0-9]{32}:[a-f0-9]{128}$/);
  assert.notEqual(user.passwordHash, password);
  assert.equal((await collection('workspaceSettings').findOne({ _id: user._id })).revision, 0);
  const cookie = await login(accounts[0], true);
  const other = await login(accounts[1]);
  const savedSession = await collection('sessions').findOne({ ownerId: user._id });
  assert.notEqual(savedSession._id, cookie.split('=')[1]);
  const { data: empty } = await call('/api/workspace', { cookie });
  assert.deepEqual(empty.operations.projects, []);
  assert.deepEqual(empty.operations.employees, []);
  assert.deepEqual(empty.payroll.periods, {});
  assert.deepEqual(empty.payroll.payments, []);
  const today = empty.today;
  const month = today.slice(0, 7);
  let current = empty;
  const baseRevision = current.revision;
  async function patch(input, status = 200, mutationId = id()) {
    const { data } = await call('/api/workspace', { method: 'PATCH', cookie, body: { revision: current.revision, mutationId, input }, status });
    if (status === 200) current = data;
    return data;
  }
  const operations = (patch, compensation) => ({ kind: 'operations', patch, compensation });
  const payroll = (command) => ({ kind: 'payroll', command, audit: { action: 'Verification', subject: 'Temporary data' } });
  const changes = (put, remove = []) => ({ put, remove });

  const employee = { id: id(), name: 'Temporary developer', initials: 'TD', category: 'developers', role: 'Developer',
    workingHoursPerDay: 8, workingDays: [1, 2, 3, 4, 5], leaveDates: [], active: true, employmentType: 'in_house' };
  const outsourced = { ...employee, id: id(), name: 'Temporary outsourced developer', employmentType: 'outsourced' };
  const compensation = { employeeId: employee.id, value: { mode: 'monthly', monthlySalary: 1600000, overtime: true, paymentMethod: '', projectAmount: 0 } };
  await patch(operations({ employees: changes([employee, outsourced]) }, compensation));
  assert.equal(await collection('employees').countDocuments({ ownerId: user._id }), 2);
  assert.equal(await collection('compensation').countDocuments({ ownerId: user._id, id: employee.id }), 1);

  const makeProject = (name, deadline) => ({ id: id(), name, clientName: 'Temporary client', lockedDate: today, targetDeliveryDate: deadline,
    priority: 'medium', currentStage: 'development', overallStatus: 'active', designEstimateHours: 0,
    devEstimateHours: 24, qaEstimateHours: 0, defaultMaintenanceMonths: 1, createdAt: today, updatedAt: today,
    history: Object.fromEntries(stageNames.map((stage) => [stage, { stage, status: stage === 'development' ? 'in_progress' : 'pending',
      assignedEmployeeIds: stage === 'development' ? [employee.id] : [], estimatedHours: stage === 'development' ? 24 : 0 }])) });
  const project = makeProject('Temporary planner project', '2099-09-30');
  const second = makeProject('Temporary second project', '2099-09-29');
  const third = makeProject('Temporary third project', '2099-09-30');
  const makeAssignment = (projectId, position) => ({ id: id(), projectId, employeeId: employee.id, stage: 'development',
    status: 'queued', queuePosition: position, estimatedHours: 24, remainingHours: 24, executionMode: 'sequential', assignedDate: today });
  const assignments = [makeAssignment(project.id, 1), makeAssignment(second.id, 2), makeAssignment(third.id, 3)];
  await patch(operations({ projects: changes([project, second, third]), assignments: changes(assignments) }));
  assert.deepEqual(current.operations.assignments.toSorted((a, b) => a.queuePosition - b.queuePosition).map((a) => a.projectId), [second.id, project.id, third.id]);
  assert.equal(await collection('projects').countDocuments({ ownerId: user._id }), 3);

  const stale = await call('/api/workspace', { method: 'PATCH', cookie, status: 409, body: {
    revision: baseRevision, mutationId: id(), input: operations({ settings: { ...empty.operations.settings, companyName: 'Stale' } }),
  } });
  assert.match(stale.data.error, /changed/);
  const sibling = (await call('/api/workspace', { cookie: other })).data;
  assert.deepEqual(sibling.operations.projects, []);
  await call('/api/workspace', { method: 'PATCH', cookie: other, status: 404,
    body: { revision: sibling.revision, mutationId: id(), input: operations({ projects: changes([], [project.id]) }) } });
  await call('/api/workspace', { method: 'PATCH', cookie: other, status: 422,
    body: { revision: sibling.revision, mutationId: id(), input: operations({ assignments: changes([assignments[0]]) }) } });
  await patch(operations({ assignments: changes([{ ...assignments[0], employeeId: outsourced.id, queuePosition: 1 }]) }));
  assert.equal((await collection('assignments').findOne({ ownerId: user._id, id: assignments[0].id })).employeeId, outsourced.id);

  await patch(payroll({ type: 'generate', month, hours: 160 }));
  await patch(payroll({ type: 'generate', month, hours: 160 }), 422);
  await patch(operations({}, { ...compensation, value: { ...compensation.value, monthlySalary: 3200000 } }));
  assert.equal(current.payroll.periods[month].rows[0].basic, 1600000);
  assert.equal(current.payroll.periods[month].rows.length, 1);
  const row = current.payroll.periods[month].rows[0];
  await patch(payroll({ type: 'review', month, original: row, actualHours: 170, extras: {
    bonus: 5000, subscription: 0, incentive: 0, previous: 0, deduction: 2000,
  } }));
  const period = await collection('payrollPeriods').findOne({ ownerId: user._id, id: month });
  const total = 1728000;
  assert.equal(period.rows[0].actualHours, 170);
  assert.equal(period.rows[0].regular, 160);
  assert.equal(period.rows[0].overtime, 10);
  assert.equal(period.salaryTotals[0].net, total);
  assert.equal(period.salaryTotals[0].overtime, 125000);
  const salaryPayment = { type: 'salaryPayment', month, rowId: row.id, amount: total, method: 'Bank Transfer', id: id(), date: today };
  const replay = id();
  await patch(payroll(salaryPayment), 200, replay);
  await patch(payroll(salaryPayment), 200, replay);
  await patch(payroll({ ...salaryPayment, id: id() }), 422);

  await patch(payroll({ type: 'periodStatus', month, status: 'Ready for Payment' }));
  await patch(payroll({ type: 'periodStatus', month, status: 'Finalized' }));
  const beforeSync = current.payroll.periods[month];
  const paymentsBeforeSync = current.payroll.payments;
  const newHire = { ...employee, id: id(), name: 'Temporary new hire' };
  await patch(operations({ employees: changes([newHire]) }, {
    ...compensation, employeeId: newHire.id, value: { ...compensation.value, monthlySalary: 950000 },
  }));
  await patch(payroll({ type: 'addEligible', month }));
  const added = current.payroll.periods[month].rows[1];
  assert.deepEqual(current.payroll.periods[month], { ...beforeSync, rows: [...beforeSync.rows, added] });
  assert.deepEqual(current.payroll.payments, paymentsBeforeSync);
  assert.equal(added.employeeId, newHire.id);
  assert.equal(added.basic, 950000);
  assert.equal(added.expected, 160);
  assert.equal(added.confirmedAt, null);
  const syncRevision = current.revision;
  await patch(payroll({ type: 'addEligible', month }));
  assert.equal(current.revision, syncRevision);
  assert.deepEqual((await collection('payrollPeriods').findOne({ ownerId: user._id, id: month })).rows, [...beforeSync.rows, added]);
  await patch(payroll({ type: 'review', month, original: added, actualHours: 160, extras: {
    bonus: 0, subscription: 0, incentive: 0, previous: 0, deduction: 0,
  } }));
  assert.equal(current.payroll.periods[month].rows[1].confirmedAt, today);

  const payable = { id: id(), employeeId: outsourced.id, projectId: project.id, amount: 300000, notes: 'Temporary invoice' };
  await patch(payroll({ type: 'createPayable', payment: payable }));
  const canceled = { ...payable, id: id() };
  await patch(payroll({ type: 'createPayable', payment: canceled }));
  await patch(payroll({ type: 'editPayable', payment: { ...payable, notes: 'Updated invoice' } }));
  await patch(payroll({ type: 'removePayable', payableId: canceled.id }));
  assert.equal(current.payroll.outsourcedPayables.length, 1);
  const payment = { type: 'payPayable', payableId: payable.id, id: id(), date: today, method: 'Cash' };
  await patch(payroll(payment));
  await patch(payroll({ ...payment, id: id() }), 422);
  await patch(payroll({ type: 'removePayable', payableId: payable.id }), 422);
  assert.equal(await collection('payments').countDocuments({ ownerId: user._id }), 2);

  const projectForMaintenance = {
    ...project, currentStage: 'maintenance',
    history: { ...project.history, development: { ...project.history.development, status: 'completed', actualCompletionDate: today },
      maintenance: { ...project.history.maintenance, status: 'in_progress', actualStartDate: '2001-01-01', assignedEmployeeIds: [employee.id] } },
  };
  const maintenance = { id: id(), projectId: project.id, developerIds: [employee.id], startDate: '2001-01-01', endDate: '2001-01-02',
    durationType: 'days', durationValue: 1, status: 'active', onHold: true };
  await patch(operations({ projects: changes([projectForMaintenance]),
    assignments: changes([{ ...current.operations.assignments.find((item) => item.id === assignments[0].id), status: 'completed', remainingHours: 0 }]),
    maintenanceRecords: changes([maintenance]) }));
  await patch(operations({ maintenanceRecords: changes([{ ...maintenance, endDate: '2001-01-03', extendedCount: 1, onHold: false }]) }));
  assert.equal(current.operations.projects.find((item) => item.id === project.id).overallStatus, 'completed');
  assert.equal((await collection('maintenanceRecords').findOne({ ownerId: user._id, id: maintenance.id })).completedAt, '2001-01-03');
  assert.ok(await collection('activityHistory').findOne({ ownerId: user._id, recordId: project.id, 'details.to': 'completed' }));
  assert.ok(await collection('activityHistory').findOne({ ownerId: user._id, recordId: maintenance.id, 'details.endDate': '2001-01-03' }));
  const history = '/api/workspace/history?projectId=' + project.id;
  const { data: activities } = await call(history, { cookie });
  assert.ok(activities.some((entry) => entry.details?.to === 'completed'));
  await call(history, { cookie: other, status: 404 });

  const legacy = { ...empty.operations, projects: [makeProject('Temporary legacy project', '2099-09-29')] };
  await patch({ kind: 'import', operations: legacy });
  await patch({ kind: 'import', operations: legacy });
  assert.equal(await collection('projects').countDocuments({ ownerId: user._id, id: legacy.projects[0].id }), 1);
  await patch(operations({ projects: changes([], [third.id]), assignments: changes([], [assignments[2].id]) }));
  assert.equal(await collection('projects').countDocuments({ ownerId: user._id, id: third.id }), 0);

  const offlineRecord = { ...maintenance, id: id(), projectId: second.id, endDate: '2099-01-01', onHold: false };
  await patch(operations({ projects: changes([{ ...second, currentStage: 'maintenance' }]),
    maintenanceRecords: changes([offlineRecord]) }));
  await collection('maintenanceRecords').updateOne({ ownerId: user._id, id: offlineRecord.id }, { $set: { endDate: '2001-01-02' } });
  const otherExpiringRecords = await collection('maintenanceRecords').countDocuments({
    ownerId: { $ne: user._id }, status: { $in: ['active', 'expiring_soon', 'expired', 'extended'] },
    onHold: { $ne: true }, endDate: { $lt: '2100-01-01' },
  });
  if (process.env.MAINTENANCE_JOB_SECRET && !otherExpiringRecords) {
    await call('/api/maintenance/expire', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.MAINTENANCE_JOB_SECRET } });
    assert.equal((await collection('projects').findOne({ ownerId: user._id, id: second.id })).currentStage, 'completed');
    console.log('Authenticated maintenance job reconciled the expired test record before a workspace read.');
  }
  current = (await call('/api/workspace', { cookie })).data;
  assert.equal(current.operations.projects.find((item) => item.id === second.id).currentStage, 'completed');

  await call('/api/auth/logout', { cookie, method: 'POST', status: 204 });
  await call('/api/workspace', { cookie, status: 401 });
  const freshCookie = await login(accounts[0]);
  const { data: restored } = await call('/api/workspace', { cookie: freshCookie });
  assert.equal(restored.revision, current.revision);
  assert.equal(restored.payroll.payments.length, 2);
  assert.equal(restored.operations.projects.length, 3);
  const { data: isolated } = await call('/api/workspace', { cookie: other });
  assert.equal(isolated.payroll.payments.length, 0);
  assert.equal(isolated.operations.projects.length, 0);
  const backup = { kind: 'import', operations: restored.operations, payroll: restored.payroll };
  const importBackup = async (revision) => (await call('/api/workspace', { method: 'PATCH', cookie: other,
    body: { revision, mutationId: id(), input: backup } })).data;
  const imported = await importBackup(isolated.revision);
  const repeated = await importBackup(imported.revision);
  assert.equal(repeated.payroll.periods[month].rows[0].basic, 1600000);
  assert.equal(repeated.payroll.payments.length, 2);
  assert.equal(repeated.operations.projects.length, restored.operations.projects.length);
  assert.equal((await call('/api/workspace', { cookie: freshCookie })).data.revision, restored.revision);
  if (process.env.MAINTENANCE_JOB_SECRET) {
    await call('/api/maintenance/expire', { method: 'POST', status: 401 });
  }
  const rateAccount = prefix + '-rate';
  accounts.push(rateAccount);
  let rateLimited = false;
  for (let attempt = 0; attempt < 26 && !rateLimited; attempt++) {
    rateWindows.add(Math.floor(Date.now() / 900000));
    const { response } = await call('/api/auth/login', { status: [401, 429], method: 'POST', body: { username: rateAccount, password } });
    rateLimited = response.status === 429;
  }
  assert.ok(rateLimited, 'Repeated logins should hit the rate limit.');
  console.log('Atlas integration passed: auth, ownership, revisions, queue, maintenance, payroll, ledger, import, and reload.');
} finally {
  try {
    const ids = (await collection('users').find({ username: { $in: accounts } }, { projection: { _id: 1 } }).toArray()).map(({ _id }) => _id);
    if (ids.length) {
      await Promise.all(collections.map((name) => collection(name).deleteMany({ ownerId: { $in: ids } })));
      await collection('workspaceSettings').deleteMany({ _id: { $in: ids } });
      await collection('users').deleteMany({ _id: { $in: ids } });
    }
    rateWindows.add(Math.floor(Date.now() / 900000));
    const testBuckets = [...rateWindows].flatMap((window) => accounts.flatMap((username) => ['signup', 'login'].map((action) =>
      createHash('sha256').update(JSON.stringify([action, 'account:' + username, window])).digest('hex'))));
    await collection('authRateLimits').deleteMany({ _id: { $in: testBuckets } });
    console.log('Temporary Atlas accounts and records removed.');
  } finally {
    await client.close();
  }
}

