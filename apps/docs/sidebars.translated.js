const { userguide } = require("./sidebars");

module.exports = { userguide: userguide.filter((item) => item.link?.id !== "development/index") };
