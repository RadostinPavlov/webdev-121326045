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
