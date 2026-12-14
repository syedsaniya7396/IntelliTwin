
from pathlib import Path

from flask import Flask, jsonify, send_from_directory

from .config import Config
from .extensions import db, login_manager
from .migrations import run_migrations


FRONTEND = Path(__file__).resolve().parent.parent / "frontend"


def create_app(overrides=None):

    app = Flask(
        __name__,
        static_folder=str(FRONTEND),
        static_url_path=""
    )

    app.config.from_object(Config)

    if overrides:
        app.config.update(overrides)

    db.init_app(app)
    login_manager.init_app(app)

    from .models import User
    from .routes import (
        auth,
        careers,
        center,
        insights,
        learning,
        practice,
        projects,
        twin
    )

    from .services.seed import seed_all

    @login_manager.user_loader
    def load_user(uid):
        return db.session.get(User, int(uid))

    @login_manager.unauthorized_handler
    def unauthorized():
        return jsonify(error="Please log in to continue."), 401

    # Register application routes
    app.register_blueprint(auth.bp)

    for module in (
        twin,
        learning,
        projects,
        careers,
        insights,
        practice,
        center
    ):
        app.register_blueprint(module.bp)

    # Homepage
    @app.get("/")
    def index():
        return send_from_directory(FRONTEND, "index.html")

    # Handle 404 errors
    @app.errorhandler(404)
    def not_found(_):
        return jsonify(error="Not found."), 404

    # Handle server errors
    @app.errorhandler(500)
    def server_error(_):
        db.session.rollback()
        return jsonify(
            error="Something went wrong on our side. Try again."
        ), 500

    # Database initialization
    with app.app_context():
        db.create_all()
        run_migrations(db.engine)
        seed_all()

    return app
if __name__ == "__main__":
    app = create_app()
    print("Starting IntelliTwin...")
    app.run(debug=True, host="127.0.0.1", port=5000) 


# Start Flask application
if __name__ == "__main__":
    app = create_app()

    app.run(
        debug=True,
        host="127.0.0.1",
        port=5000
    )
