/* Datos del webinar. Es el ÚNICO sitio que se edita para cambiar fecha, hora o sala
   (el backend los lee de aquí en sus pruebas y los repite en api/webinar.py).
   "sala" vacía = la página dice «te enviamos el enlace al correo». */
window.WEBINAR = {
  "edicion": "enero-2027",
  "dias": ["2027-01-20T10:00:00-05:00", "2027-01-21T10:00:00-05:00"],
  "minutos": 75,
  "sala": ""
};
