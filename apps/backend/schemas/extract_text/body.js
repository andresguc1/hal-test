// schemas/extract_text/body.js

import Joi from 'joi';

const extractTextBodySchema = Joi.object({
    selector: Joi.string().trim().required().messages({
        'any.required': 'El selector es obligatorio para extraer texto.',
        'string.empty': 'El selector no puede estar vacío.',
    }),

    variableName: Joi.string().trim().required().messages({
        'any.required': 'El nombre de la variable (variableName) es obligatorio.',
        'string.empty': 'El nombre de la variable no puede estar vacío.',
    }),

    ifEmpty: Joi.string().valid('ok', 'fail').optional().default('ok'),

    timeout: Joi.number().min(0).optional(),

    browserId: Joi.string().allow(null, '').optional(),
});

export default extractTextBodySchema;
