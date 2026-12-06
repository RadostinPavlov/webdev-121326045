const test = require('node:test');
const assert = require('node:assert/strict');
const { createEventService } = require('../../src/services/event.service');

const organizer = { id: 2, role: 'organizer' };
const inDays = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

// R9 (partner review): a capacity above the PostgreSQL integer range reached the database.
test('R9 createEvent rejects a capacity above 2147483647', async () => {
    let created = false;
    const service = createEventService({
        async createEvent(event) {
            created = true;
            return event;
        }
    });

    await assert.rejects(
        service.createEvent(organizer, { title: 'Huge', date: inDays(3), capacity: 3000000000 }),
        { code: 'VALIDATION_ERROR' }
    );
    assert.equal(created, false);
    const event = await service.createEvent(organizer, { title: 'Max', date: inDays(3), capacity: 2147483647 });
    assert.equal(event.capacity, 2147483647);
});

function cancellationFixture(eventDate) {
    const deleted = [];
    const service = createEventService({
        async getRegistrationById(id) {
            return id === 10 ? { id: 10, eventId: 1, userId: 100 } : null;
        },
        async getEventById(id) {
            return eventDate && id === 1 ? { id: 1, date: eventDate, capacity: 5 } : null;
        },
        async deleteRegistration(id) {
            deleted.push(id);
        }
    });
    return { service, deleted };
}

// R17 (partner review): a member could cancel a registration after the event had started.
test('R17 a registration cannot be cancelled once the event has started', async () => {
    const { service, deleted } = cancellationFixture(new Date(Date.now() - 60 * 60 * 1000));

    await assert.rejects(service.cancelRegistration(10, 100), {
        code: 'EVENT_STARTED',
        message: 'This event has already started'
    });
    assert.deepEqual(deleted, []);
});

test('R17 a registration for a future event can still be cancelled', async () => {
    const future = cancellationFixture(inDays(2));
    assert.deepEqual(await future.service.cancelRegistration(10, 100), { message: 'Registration cancelled' });
    assert.deepEqual(future.deleted, [10]);

    const missingEvent = cancellationFixture(null);
    assert.deepEqual(await missingEvent.service.cancelRegistration(10, 100), { message: 'Registration cancelled' });
});
