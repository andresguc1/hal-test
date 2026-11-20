import Joi from 'joi';

const extractTextSchema = Joi.object({
    selector: Joi.string().trim().required(),
    variableName: Joi.string().trim().required(),
    ifEmpty: Joi.string().valid('ok', 'fail').optional().default('ok'),
    timeout: Joi.number().min(0).optional(),
}).unknown(true);

export default extractTextSchema;
