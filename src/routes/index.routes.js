const express = require("express"); 
const router = express.Router(); 

const homeController = require("../controllers/homeController");

router.get("/", homeController.mostrarHome);

module.exports = router;