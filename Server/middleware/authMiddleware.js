const jwt = require('jsonwebtoken');

module.exports = function (req, res, next) {
  // Read token from incoming request headers
  const authHeader = req.header('Authorization');

  if (!authHeader) {
    return res.status(401).json({ message: 'Access denied. No authorization token provided.' });
  }

  try {
    // Extract token string (handles 'Bearer <token>' or raw token)
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : authHeader;

    // Verify token validity using our secret key
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded; // Attach user payload (id, email) to request object
    next(); // Pass control to the next function
  } catch (error) {
    res.status(400).json({ message: 'Invalid or expired token.' });
  }
};