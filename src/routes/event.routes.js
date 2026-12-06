const express = require('express');
const modelAssistanceService = require('../services/model-assistance.service');

function parseId(value) {
    if (!/^[1-9]\d*$/.test(value)) {
        return null;
    }

    const id = Number(value);
    // PostgreSQL INTEGER stops at 2147483647; larger ids never reach the database (R9).
    return id <= 2147483647 ? id : null;
}

function sendServiceError(res, error, next) {
    const statusByCode = {
        VALIDATION_ERROR: 400,
        INVALID_IMAGE: 400,
        EVENT_NOT_FOUND: 404,
        FORBIDDEN: 403,
        EMAIL_TAKEN: 409,
        EVENT_STARTED: 409,
        ALREADY_REGISTERED: 409,
        EVENT_FULL: 409,
        REGISTRATION_FORBIDDEN: 403,
        REGISTRATION_NOT_FOUND: 404
    };
    const status = statusByCode[error.code];

    if (!status) {
        return next(error);
    }

    return res.status(status).json({ error: error.message });
}

function createEventRouter(
    eventService,
    injectedModelAssistanceService = modelAssistanceService
) {
    const router = express.Router();

    router.post('/description-draft', async (req, res, next) => {
        if (!req.session.user) {
            return res.status(401).json({ error: 'Not signed in' });
        }

        try {
            const result = await injectedModelAssistanceService.draftDescription(
                req.session.user,
                req.body
            );
            return res.json(result);
        } catch (error) {
            return sendServiceError(res, error, next);
        }
    });

    router.post(
        '/poster-extraction',
        (req, res, next) => {
            if (!req.session.user) {
                return res.status(401).json({ error: 'Not signed in' });
            }
            return next();
        },
        express.json({ limit: '6mb' }),
        async (req, res, next) => {
            try {
                const result = await injectedModelAssistanceService.extractFromPoster(
                    req.session.user,
                    req.body
                );
                return res.json(result);
            } catch (error) {
                return sendServiceError(res, error, next);
            }
        }
    );

    router.get('/', async (req, res, next) => {
        if (!req.session.user) {
            return res.status(401).json({ error: 'Not signed in' });
        }

        try {
            const events = await eventService.listUpcomingEvents(req.session.user.id);
            return res.json(events);
        } catch (error) {
            return sendServiceError(res, error, next);
        }
    });

    router.post('/', async (req, res, next) => {
        if (!req.session.user) {
            return res.status(401).json({ error: 'Not signed in' });
        }

        try {
            const event = await eventService.createEvent(req.session.user, req.body);
            return res.status(201).json(event);
        } catch (error) {
            return sendServiceError(res, error, next);
        }
    });

    router.get('/:eventId/attendees', async (req, res, next) => {
        if (!req.session.user) {
            return res.status(401).json({ error: 'Not signed in' });
        }

        const eventId = parseId(req.params.eventId);
        if (eventId === null) {
            return res.status(400).json({ error: 'Invalid event id' });
        }

        try {
            const attendees = await eventService.listEventAttendees(
                eventId,
                req.session.user
            );
            return res.json(attendees);
        } catch (error) {
            return sendServiceError(res, error, next);
        }
    });

    router.post('/:eventId/registrations', async (req, res, next) => {
        if (!req.session.user) {
            return res.status(401).json({ error: 'Not signed in' });
        }

        const eventId = parseId(req.params.eventId);
        if (eventId === null) {
            return res.status(400).json({ error: 'Invalid event id' });
        }

        try {
            const result = await eventService.registerForEvent(
                eventId,
                req.session.user.id
            );
            return res.status(201).json(result);
        } catch (error) {
            return sendServiceError(res, error, next);
        }
    });

    return router;
}

function createRegistrationRouter(eventService) {
    const router = express.Router();

    router.delete('/:registrationId', async (req, res, next) => {
        if (!req.session.user) {
            return res.status(401).json({ error: 'Not signed in' });
        }

        const registrationId = parseId(req.params.registrationId);
        if (registrationId === null) {
            return res.status(400).json({ error: 'Invalid registration id' });
        }

        try {
            const result = await eventService.cancelRegistration(
                registrationId,
                req.session.user.id
            );
            return res.json(result);
        } catch (error) {
            return sendServiceError(res, error, next);
        }
    });

    return router;
}

module.exports = { createEventRouter, createRegistrationRouter };
